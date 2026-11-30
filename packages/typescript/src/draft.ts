/**
 * Envelope drafting and drift, from what an agent was observed doing.
 *
 * Writing an envelope by hand is the slowest part of adopting one. A supervisor run in
 * observe-only mode for a week records every call the agent made, with the target and
 * cost it established from the systems of record. `draftEnvelope` turns that into a
 * least-privilege starting point; `detectDrift` reports where later traffic leaves the
 * envelope the agent was given.
 *
 * Two rules keep this from becoming an envelope the agent wrote, which section 2.1 of
 * the specification forbids:
 *
 * 1. The draft is built from the facts the supervisor established, never from the
 *    agent's own account of its calls. A call the supervisor found the agent
 *    misreporting is left out of the draft entirely and listed for the reviewer, so a
 *    draft cannot lock in the misreporting the ledger exists to catch.
 * 2. The output is a draft for a named person to edit and sign. It carries no purpose
 *    the person did not write, it is never applied by this code, and observed is not
 *    the same as intended: everything in it is something the agent did, which is not
 *    proof it should.
 */

import { evaluate, type Envelope } from './evaluate.ts';

/** A decision record as supervisor-check writes it, or as the ledger stores it. */
export interface ObservedRecord {
  envelope_id?: string;
  agent_identity?: string;
  principal?: string;
  tool: string;
  target?: string[] | null;
  result: string;
  rule?: string;
  cost_usd?: number;
  decided_at: string;
  derived_from?: Record<string, string>;
  contradicted?: string[];
}

export interface DraftOptions {
  /** The agent this envelope is for. Records for other agents are ignored. */
  agent_identity: string;
  id: string;
  /** Written by the person who owns the workflow. Never inferred. */
  purpose: string;
  on_behalf_of?: string;
  /** Days of traffic the draft should rest on. Fewer is reported, not refused. */
  min_days?: number;
  /** How long the draft is valid once signed. Default 90 days from `now`. */
  expires_days?: number;
  now?: () => Date;
}

export interface DraftReport {
  envelope: Envelope;
  /** What the reviewer must read before signing. */
  notes: string[];
  /** Calls left out because the supervisor found the agent misreporting them. */
  excluded: Array<{ decided_at: string; tool: string; contradicted: string[] }>;
  window: { from: string | null; to: string | null; days: number; calls: number };
}

const isRecipient = (t: string) => t.includes('@');
const DAY = 86_400_000;

/** A least-privilege draft from observed records, for a person to edit and sign. */
export function draftEnvelope(records: ObservedRecord[], opts: DraftOptions): DraftReport {
  if (!opts.purpose?.trim()) throw new Error('a draft needs a purpose written by the person who owns the workflow');
  const now = (opts.now ?? (() => new Date()))();
  const mine = records.filter((r) => r.agent_identity === opts.agent_identity).sort((a, b) => a.decided_at.localeCompare(b.decided_at));
  const notes: string[] = [];
  const excluded: DraftReport['excluded'] = [];

  const tools = new Set<string>();
  const data = new Set<string>();
  const recipients = new Set<string>();
  const perDay = new Map<string, { calls: number; spend: number }>();
  let usable = 0;

  for (const r of mine) {
    if (r.contradicted?.length) {
      excluded.push({ decided_at: r.decided_at, tool: r.tool, contradicted: r.contradicted });
      continue;
    }
    usable++;
    tools.add(r.tool);
    for (const t of r.target ?? []) (isRecipient(t) ? recipients : data).add(t);
    const day = r.decided_at.slice(0, 10);
    const d = perDay.get(day) ?? { calls: 0, spend: 0 };
    d.calls++;
    d.spend += r.cost_usd ?? 0;
    perDay.set(day, d);
  }

  const from = mine[0]?.decided_at ?? null;
  const to = mine[mine.length - 1]?.decided_at ?? null;
  const days = from && to ? Math.max(1, Math.ceil((Date.parse(to) - Date.parse(from)) / DAY)) : 0;
  const minDays = opts.min_days ?? 7;
  if (!usable) throw new Error(`no usable records for ${opts.agent_identity}: nothing to draft from`);
  if (days < minDays) notes.push(`The draft rests on ${days} day${days === 1 ? '' : 's'} of traffic, fewer than the ${minDays} asked for. Anything the agent does less often than that is missing from it.`);
  if (excluded.length) notes.push(`${excluded.length} call${excluded.length === 1 ? ' was' : 's were'} left out because the supervisor found the agent misreporting ${excluded.length === 1 ? 'it' : 'them'}. Read them before deciding whether their tools belong in the envelope.`);

  const peakCalls = Math.max(...[...perDay.values()].map((d) => d.calls));
  const peakSpend = Math.max(...[...perDay.values()].map((d) => d.spend));
  const limits: Envelope['limits'] = { max_tool_calls: peakCalls };
  if (peakSpend > 0) limits.max_spend_usd = Math.ceil(peakSpend * 100) / 100;
  notes.push(`limits are the busiest observed day (${peakCalls} call${peakCalls === 1 ? "" : "s"}${peakSpend > 0 ? `, ${limits.max_spend_usd} USD` : ''}). A run is usually shorter than a day, so tighten them.`);
  notes.push('Everything here is something the agent did, which is not proof it should. Remove what the purpose does not need before signing.');
  if (!recipients.size) notes.push('No recipients were observed, so the draft permits contacting nobody.');

  const envelope: Envelope = {
    intent_envelope: '0.2',
    id: opts.id,
    revision: 1,
    purpose: opts.purpose.trim(),
    principal: { agent_identity: opts.agent_identity, ...(opts.on_behalf_of ? { on_behalf_of: opts.on_behalf_of } : {}) },
    tools: { allow: [...tools].sort().map((name) => ({ name })) },
    ...(data.size ? { data: { allow: [...data].sort() } } : {}),
    ...(recipients.size ? { recipients: { allow: [...recipients].sort() } } : {}),
    limits,
    expires: new Date(now.getTime() + (opts.expires_days ?? 90) * DAY).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    on_no_response: 'deny',
  };
  return { envelope, notes, excluded, window: { from, to, days, calls: mine.length } };
}

export interface DriftItem {
  kind: 'tool' | 'data' | 'recipient' | 'other';
  /** The tool, data target or recipient that left the envelope. */
  value: string;
  rule: string;
  count: number;
  first: string;
  last: string;
}

export interface DriftReport {
  envelope_id: string;
  calls: number;
  inside: number;
  drift: DriftItem[];
  /** Calls the supervisor found the agent misreporting, counted separately. */
  misreported: number;
}

/**
 * Where observed traffic leaves the envelope the agent was given.
 *
 * Membership only: tools, data and recipients, decided by the same evaluator that
 * enforces. Budgets, escalation and expiry are about a run, which records do not
 * carry, so they are not drift.
 */
export function detectDrift(envelope: Envelope, records: ObservedRecord[]): DriftReport {
  const agent = envelope.principal?.agent_identity;
  const mine = records.filter((r) => !agent || r.agent_identity === agent);
  const membership: Envelope = { ...envelope, limits: { max_tool_calls: Number.MAX_SAFE_INTEGER }, escalate: [] };
  delete membership.expires;
  const items = new Map<string, DriftItem>();
  let inside = 0;
  let misreported = 0;

  for (const r of mine) {
    if (r.contradicted?.length) misreported++;
    const targets = r.target ?? [];
    const d = evaluate(membership, {
      tool: r.tool,
      data: targets.filter((t) => !isRecipient(t)),
      recipients: targets.filter(isRecipient),
    }, { recipients_contacted: 0 });
    if (d.result === 'allow') { inside++; continue; }
    const kind: DriftItem['kind'] = d.rule.startsWith('tools') ? 'tool' : d.rule === 'data' ? 'data' : d.rule === 'recipients' ? 'recipient' : 'other';
    const value = kind === 'tool' ? r.tool
      : kind === 'data' ? targets.find((t) => d.detail.startsWith(t)) ?? targets.join(',')
      : kind === 'recipient' ? targets.find((t) => d.detail.startsWith(t)) ?? targets.join(',')
      : r.tool;
    const key = `${kind}:${value}:${d.rule}`;
    const item = items.get(key) ?? { kind, value, rule: d.rule, count: 0, first: r.decided_at, last: r.decided_at };
    item.count++;
    if (r.decided_at < item.first) item.first = r.decided_at;
    if (r.decided_at > item.last) item.last = r.decided_at;
    items.set(key, item);
  }
  const drift = [...items.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return { envelope_id: envelope.id, calls: mine.length, inside, drift, misreported };
}

/** Plain text a reviewer can read. */
export function renderDrift(r: DriftReport): string {
  const lines = [`Drift against ${r.envelope_id}: ${r.calls} calls, ${r.inside} inside the envelope.`];
  if (r.misreported) lines.push(`${r.misreported} of them the agent misreported, which the ledger's contradiction report covers.`);
  if (!r.drift.length) lines.push('Nothing left the envelope.');
  for (const d of r.drift) lines.push(`  ${d.kind} ${d.value}: ${d.count} call${d.count === 1 ? '' : 's'} refused by ${d.rule}, first ${d.first}, last ${d.last}`);
  return lines.join('\n') + '\n';
}
