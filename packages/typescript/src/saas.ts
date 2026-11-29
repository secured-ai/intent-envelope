/**
 * Resource-scoped SaaS access: a user's standing session, narrowed to what the task named.
 *
 * An agent acting for a user usually holds that user's OAuth token, and the token reaches
 * everything the user can reach. The Google Workspace briefing put it plainly: a
 * dedicated client ID says which agent acted and least-privilege scopes say which API
 * families it may call, but neither narrows what it can reach, because the user's
 * standing authorization sits underneath both.
 *
 * The gateway here is the narrowing. It holds the user's token and the agent never does.
 * The agent gets a task handle instead, which is bound to one task, the resources that
 * task named, and the envelope's expiry. For every request the gateway:
 *
 *   1. works out which resource the request touches, from the request's own path;
 *   2. asks the system, with read-only calls, what contains that resource: the folders
 *      above a Drive file, the thread a message belongs to;
 *   3. decides the call against the envelope's `data.task_scope` rule with those facts;
 *   4. forwards it with the user's token only if the decision is allow.
 *
 * Step 2 is the part that matters. The agent's arguments can claim any folder. The
 * system's answer about where a file actually lives is the fact the decision uses,
 * which is specification section 2.1 requirement 2.
 *
 * A request this cannot place, such as a mailbox-wide search or a SOQL query, has no
 * resource facts, and a task-scoped system refuses a call without them. That is
 * deliberate: a query that can reach anything is the standing authorization again.
 */

import { randomBytes } from 'node:crypto';
import { EnforcementPoint } from './enforce.ts';
import type { Decision, Envelope, ResourceFacts, TaskResource } from './evaluate.ts';

export type SaasSystem = 'gmail' | 'google.drive' | 'm365.mail' | 'm365.files' | 'slack' | 'salesforce';
export const SAAS_SYSTEMS: SaasSystem[] = ['gmail', 'google.drive', 'm365.mail', 'm365.files', 'slack', 'salesforce'];

export interface SaasRequest {
  method: string;
  /** The API path, without the host: /drive/v3/files/abc, /api/chat.postMessage. */
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
}

/** A read-only GET against the system, with the user's token. Returns parsed JSON. */
export type Reader = (path: string, query?: Record<string, string>) => Promise<Record<string, unknown>>;

/** How far up a folder tree to walk before giving up. Deeper trees are refused, not guessed. */
export const MAX_DEPTH = 32;

function trimSlashes(path: string): string {
  // A loop rather than /\/+$/, which backtracks badly on a long run of slashes.
  let end = path.length;
  while (end > 1 && path.charCodeAt(end - 1) === 47) end--;
  return path.slice(0, end);
}
const at = (path: string, re: RegExp) => (path.length > 2048 ? null : re.exec(trimSlashes(path)));
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/**
 * Which resource a request touches, and what contains it, as the system reports them.
 * Null when the request cannot be placed on one resource.
 */
export async function establishResource(system: SaasSystem, req: SaasRequest, read: Reader): Promise<ResourceFacts | null> {
  const p = req.path;
  let m: RegExpExecArray | null;

  if (system === 'gmail') {
    if ((m = at(p, /^\/gmail\/v1\/users\/[^/]+\/threads\/([^/]+)$/))) return { system, id: m[1]!, ancestors: [] };
    if ((m = at(p, /^\/gmail\/v1\/users\/([^/]+)\/messages\/([^/]+)(?:\/attachments\/[^/]+)?$/))) {
      const msg = await read(`/gmail/v1/users/${m[1]}/messages/${m[2]}`, { format: 'minimal' });
      const thread = str(msg.threadId);
      return { system, id: m[2]!, ancestors: thread ? [thread] : [] };
    }
    return null;
  }

  if (system === 'google.drive') {
    let id: string | undefined;
    if ((m = at(p, /^\/drive\/v3\/files\/([^/]+)(?:\/export)?$/))) id = m[1];
    else if (at(p, /^\/drive\/v3\/files$/) && req.method.toUpperCase() === 'GET') {
      // A listing is placeable only when it is a listing of one folder.
      const q = /^\s*'([^']+)'\s+in\s+parents\s*$/.exec(req.query?.q ?? '');
      id = q?.[1];
    }
    if (!id) return null;
    const ancestors: string[] = [];
    let cursor = id;
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const f = await read(`/drive/v3/files/${cursor}`, { fields: 'id,parents', supportsAllDrives: 'true' });
      const parent = Array.isArray(f.parents) ? str(f.parents[0]) : undefined;
      if (!parent) return { system, id, ancestors };
      ancestors.push(parent);
      cursor = parent;
    }
    return null;
  }

  if (system === 'm365.files') {
    if (!(m = at(p, /^\/v1\.0\/drives\/([^/]+)\/items\/([^/]+)(?:\/(?:children|content))?$/))) return null;
    const [, drive, id] = m as unknown as [string, string, string];
    const ancestors: string[] = [];
    let cursor = id;
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const item = await read(`/v1.0/drives/${drive}/items/${cursor}`, { $select: 'id,parentReference' });
      const parent = str((item.parentReference as Record<string, unknown> | undefined)?.id);
      if (!parent) return { system, id, ancestors };
      ancestors.push(parent);
      cursor = parent;
    }
    return null;
  }

  if (system === 'm365.mail') {
    if (!(m = at(p, /^\/v1\.0\/(?:me|users\/[^/]+)\/messages\/([^/]+)$/))) return null;
    const prefix = p.slice(0, p.indexOf('/messages/'));
    const msg = await read(`${prefix}/messages/${m[1]}`, { $select: 'id,conversationId' });
    const conversation = str(msg.conversationId);
    return { system, id: m[1]!, ancestors: conversation ? [conversation] : [] };
  }

  if (system === 'slack') {
    if (!at(p, /^\/api\/(conversations\.history|conversations\.replies|chat\.postMessage|conversations\.info)$/)) return null;
    const args = { ...(req.query ?? {}), ...(req.body ?? {}) } as Record<string, unknown>;
    const channel = str(args.channel);
    if (!channel) return null;
    const thread = str(args.thread_ts) ?? str(args.ts);
    return thread ? { system, id: `${channel}/${thread}`, ancestors: [channel] } : { system, id: channel, ancestors: [] };
  }

  if (system === 'salesforce') {
    if (!(m = at(p, /^\/services\/data\/v[\d.]+\/sobjects\/([A-Za-z0-9_]+)\/([A-Za-z0-9]{15,18})$/))) return null;
    const [, type, id] = m as unknown as [string, string, string];
    // A record sits under its account where it has one. Read the field rather than
    // trusting a value in the request body.
    const fields = type === 'Account' ? 'Id,ParentId' : 'Id,AccountId';
    const rec = await read(`/services/data/v60.0/sobjects/${type}/${id}`, { fields });
    const parent = str(rec.AccountId) ?? str(rec.ParentId);
    return { system, id, ancestors: parent ? [parent] : [] };
  }

  return null;
}

export interface SystemConnection {
  /** https://www.googleapis.com, https://graph.microsoft.com, https://slack.com, your Salesforce instance. */
  baseUrl: string;
  /** The user's token. Held here, and never handed to the agent. */
  token: string;
}

export interface GatewayOptions {
  envelope: Envelope;
  /** The user's connections, by system. */
  systems: Partial<Record<SaasSystem, SystemConnection>>;
  fetch?: typeof fetch;
  now?: () => Date;
  onDecision?: (decision: Decision, task: { run_id: string; task_id: string }) => void;
}

export interface TaskOpen {
  run_id: string;
  task_id: string;
  /**
   * What the task named, established from the user's own request: the thread they
   * opened, the folder they picked. Never from the agent, which would be the agent
   * scoping itself.
   */
  resources: TaskResource[];
}

export interface GatewayResponse {
  status: number;
  body: unknown;
  decision?: { result: string; rule: string; detail: string };
}

interface Task extends TaskOpen {
  point: EnforcementPoint;
  expiresAt: number;
}

/**
 * Hold the user's tokens, hand the agent task handles, and forward only what a task's
 * resources cover.
 */
export function createSaasGateway(options: GatewayOptions) {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const tasks = new Map<string, Task>();
  const envelopeEnds = options.envelope.expires ? Date.parse(options.envelope.expires) : Number.POSITIVE_INFINITY;

  const reader = (conn: SystemConnection): Reader => async (path, query) => {
    const url = new URL(path, conn.baseUrl);
    for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
    const res = await doFetch(url, { method: 'GET', headers: { authorization: `Bearer ${conn.token}`, accept: 'application/json' } });
    if (!res.ok) throw new Error(`${url.pathname} answered ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  };

  return {
    /** Start a task. Returns the handle the agent uses in place of the user's token. */
    openTask(task: TaskOpen): { handle: string; expires_at: string } {
      if (!task.resources.length) throw new Error('a task must name at least one resource');
      const handle = `tsk_${randomBytes(24).toString('base64url')}`;
      const point = new EnforcementPoint(options.envelope, {
        runId: task.run_id,
        taskId: task.task_id,
        taskResources: task.resources,
        now: () => now().toISOString(),
        onDecision: (d) => options.onDecision?.(d, { run_id: task.run_id, task_id: task.task_id }),
      });
      tasks.set(handle, { ...task, point, expiresAt: envelopeEnds });
      return { handle, expires_at: Number.isFinite(envelopeEnds) ? new Date(envelopeEnds).toISOString() : '' };
    },

    /** End a task. Its handle stops working at once, whatever the user's token does. */
    closeTask(handle: string): boolean {
      return tasks.delete(handle);
    },

    /** Decide one agent request and, if it is allowed, forward it with the user's token. */
    async handle(handle: string, tool: string, system: SaasSystem, req: SaasRequest): Promise<GatewayResponse> {
      const task = tasks.get(handle);
      if (!task) return { status: 401, body: { error: 'unknown or closed task handle' } };
      if (now().getTime() >= task.expiresAt) {
        tasks.delete(handle);
        return { status: 401, body: { error: 'the task handle expired with its envelope' } };
      }
      const conn = options.systems[system];
      if (!conn) return { status: 400, body: { error: `no ${system} connection` } };
      // The gateway exists to narrow. A system the envelope does not scope, or a tool not
      // granted for this system, would be the user's whole session passed through.
      if (!(options.envelope.data?.task_scope ?? []).includes(system)) {
        return { status: 403, body: { error: `${system} is not on data.task_scope, so this gateway will not forward to it` } };
      }
      const grant = (options.envelope.tools?.allow ?? []).find((g) => g.name === tool);
      if (grant && grant.system !== system) {
        return { status: 403, body: { error: `${tool} is not granted for ${system}` } };
      }

      let resource: ResourceFacts | null = null;
      try {
        resource = await establishResource(system, req, reader(conn));
      } catch (e) {
        // A resource the gateway could not look up is not one it may assume is in scope.
        resource = null;
        void e;
      }
      const d = task.point.check(tool, req.body ?? {}, resource ? { resource } : {});
      const decision = { result: d.result, rule: d.rule, detail: d.detail };
      if (d.result !== 'allow') return { status: 403, body: { error: d.detail }, decision };

      const url = new URL(req.path, conn.baseUrl);
      for (const [k, v] of Object.entries(req.query ?? {})) url.searchParams.set(k, v);
      const res = await doFetch(url, {
        method: req.method,
        headers: { authorization: `Bearer ${conn.token}`, 'content-type': 'application/json', accept: 'application/json' },
        ...(req.body && req.method.toUpperCase() !== 'GET' ? { body: JSON.stringify(req.body) } : {}),
      });
      const text = await res.text();
      let body: unknown = text;
      try { body = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, body, decision };
    },

    /** How many tasks hold a live handle. */
    get open(): number { return tasks.size; },
  };
}
