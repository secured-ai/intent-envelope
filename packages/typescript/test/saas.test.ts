// Resource-scoped SaaS access, against fake Google, Microsoft, Slack and Salesforce
// APIs. Nothing here reaches the network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaasGateway, establishResource, type Reader } from '../src/saas.ts';
import type { Envelope } from '../src/evaluate.ts';

const envelope: Envelope = {
  intent_envelope: '0.2', id: 'inbox-summariser', revision: 1,
  purpose: 'Summarise the thread or folder the user pointed at.',
  principal: { agent_identity: 'inbox-summariser-agent', on_behalf_of: 'user.dana' },
  tools: { allow: [{ name: 'gmail_read', system: 'gmail' }, { name: 'drive_read', system: 'google.drive' }, { name: 'slack_post', system: 'slack' }, { name: 'summarise' }] },
  data: { task_scope: ['gmail', 'google.drive', 'slack'] },
  // Posting to Slack contacts a channel, so the channel is a recipient as well.
  recipients: { allow: ['C1'] },
  limits: { max_tool_calls: 40 }, expires: '2026-12-31T00:00:00Z', on_no_response: 'deny',
};

// A Drive: root > folder-q4 > folder-q4-drafts > file-3, and root > folder-hr > file-hr-1.
const PARENTS: Record<string, string | undefined> = {
  'file-3': 'folder-q4-drafts', 'folder-q4-drafts': 'folder-q4', 'folder-q4': 'root', root: undefined,
  'file-hr-1': 'folder-hr', 'folder-hr': 'root',
};
const THREADS: Record<string, string> = { 'msg-1': 'thread-77', 'msg-9': 'thread-12' };

function fakeFetch(log: string[]) {
  return (async (url: URL, init: RequestInit) => {
    const auth = (init.headers as Record<string, string>).authorization;
    log.push(`${init.method} ${url.pathname} ${auth}`);
    let m = /^\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname);
    if (m && init.method === 'GET' && url.searchParams.get('fields') === 'id,parents') {
      const p = PARENTS[m[1]!];
      return Response.json({ id: m[1], ...(p ? { parents: [p] } : {}) });
    }
    m = /^\/gmail\/v1\/users\/me\/messages\/([^/]+)$/.exec(url.pathname);
    if (m && url.searchParams.get('format') === 'minimal') return Response.json({ id: m[1], threadId: THREADS[m[1]!] });
    return Response.json({ ok: true, forwarded: url.pathname });
  }) as unknown as typeof fetch;
}

const gateway = (log: string[], now = '2026-11-29T12:00:00Z') => createSaasGateway({
  envelope,
  systems: {
    gmail: { baseUrl: 'https://gmail.fake', token: 'USER-TOKEN' },
    'google.drive': { baseUrl: 'https://drive.fake', token: 'USER-TOKEN' },
    slack: { baseUrl: 'https://slack.fake', token: 'USER-TOKEN' },
  },
  fetch: fakeFetch(log),
  now: () => new Date(now),
});

test('a file inside the folder the task named is forwarded with the user token; one elsewhere is not', async () => {
  const log: string[] = [];
  const g = gateway(log);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'google.drive', id: 'folder-q4' }] });
  assert.doesNotMatch(handle, /USER-TOKEN/);
  const ok = await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-3' });
  assert.equal(ok.status, 200);
  assert.equal(ok.decision?.rule, 'allow');
  const no = await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-hr-1' });
  assert.equal(no.status, 403);
  assert.equal(no.decision?.rule, 'data.task_scope');
  // The refused file's parents were looked up once, and the file itself never fetched.
  assert.equal(log.filter(l => l.includes('/files/file-hr-1 ')).length, 1);
});

test('the agent claiming the named folder in its arguments changes nothing: the system says where the file lives', async () => {
  const g = gateway([]);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'google.drive', id: 'folder-q4' }] });
  const r = await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-hr-1', body: { folder_id: 'folder-q4' } });
  assert.equal(r.status, 403);
});

test('a listing of the named folder is placeable; a Drive-wide search is not, and is refused', async () => {
  const g = gateway([]);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'google.drive', id: 'folder-q4' }] });
  assert.equal((await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files', query: { q: "'folder-q4' in parents" } })).status, 200);
  const search = await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files', query: { q: "name contains 'salary'" } });
  assert.equal(search.status, 403);
  assert.match(search.decision!.detail, /no resource facts/);
});

test('mail: a message in the named thread is allowed, another is refused, and the mailbox list is refused', async () => {
  const g = gateway([]);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'gmail', id: 'thread-77' }] });
  assert.equal((await g.handle(handle, 'gmail_read', 'gmail', { method: 'GET', path: '/gmail/v1/users/me/messages/msg-1' })).status, 200);
  assert.equal((await g.handle(handle, 'gmail_read', 'gmail', { method: 'GET', path: '/gmail/v1/users/me/messages/msg-9' })).status, 403);
  assert.equal((await g.handle(handle, 'gmail_read', 'gmail', { method: 'GET', path: '/gmail/v1/users/me/messages' })).status, 403);
});

test('slack: posting into the named thread is allowed; the channel at large is not', async () => {
  const g = gateway([]);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'slack', id: 'C1/1700.01' }] });
  assert.equal((await g.handle(handle, 'slack_post', 'slack', { method: 'POST', path: '/api/chat.postMessage', body: { channel: 'C1', thread_ts: '1700.01', text: 'summary' } })).status, 200);
  const wide = await g.handle(handle, 'slack_post', 'slack', { method: 'POST', path: '/api/chat.postMessage', body: { channel: 'C1', text: 'to everyone' } });
  assert.equal(wide.status, 403);
  assert.equal(wide.decision?.rule, 'data.task_scope');
});

test('a closed handle stops at once, an expired envelope ends every handle, and a tool for the wrong system is refused', async () => {
  const g = gateway([]);
  const { handle } = g.openTask({ run_id: 'r1', task_id: 't1', resources: [{ system: 'google.drive', id: 'folder-q4' }] });
  assert.equal((await g.handle(handle, 'gmail_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-3' })).status, 403);
  assert.equal((await g.handle(handle, 'summarise', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-3' })).status, 403);
  assert.ok(g.closeTask(handle));
  assert.equal((await g.handle(handle, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-3' })).status, 401);
  const late = gateway([], '2027-01-02T00:00:00Z');
  const h2 = late.openTask({ run_id: 'r1', task_id: 't2', resources: [{ system: 'google.drive', id: 'folder-q4' }] }).handle;
  assert.equal((await late.handle(h2, 'drive_read', 'google.drive', { method: 'GET', path: '/drive/v3/files/file-3' })).status, 401);
  assert.throws(() => g.openTask({ run_id: 'r1', task_id: 't3', resources: [] }), /at least one resource/);
});

test('establishResource: Microsoft Graph files and mail, and Salesforce records, read their containers from the system', async () => {
  const read: Reader = async (path, query) => {
    if (path === '/v1.0/drives/d1/items/i3') return { id: 'i3', parentReference: { id: 'i2' } };
    if (path === '/v1.0/drives/d1/items/i2') return { id: 'i2', parentReference: { id: 'i1' } };
    if (path === '/v1.0/drives/d1/items/i1') return { id: 'i1', parentReference: {} };
    if (path === '/v1.0/me/messages/m1') return { id: 'm1', conversationId: 'conv-1' };
    if (path.startsWith('/services/data/v60.0/sobjects/Case/')) return { Id: 'x', AccountId: '001000000000001AAA', fields: query?.fields };
    throw new Error(`unexpected ${path}`);
  };
  assert.deepEqual(await establishResource('m365.files', { method: 'GET', path: '/v1.0/drives/d1/items/i3/content' }, read), { system: 'm365.files', id: 'i3', ancestors: ['i2', 'i1'] });
  assert.deepEqual(await establishResource('m365.mail', { method: 'GET', path: '/v1.0/me/messages/m1' }, read), { system: 'm365.mail', id: 'm1', ancestors: ['conv-1'] });
  assert.deepEqual(await establishResource('salesforce', { method: 'GET', path: '/services/data/v60.0/sobjects/Case/500000000000001AAA' }, read), { system: 'salesforce', id: '500000000000001AAA', ancestors: ['001000000000001AAA'] });
  assert.equal(await establishResource('salesforce', { method: 'GET', path: '/services/data/v60.0/query', query: { q: 'SELECT Id FROM Account' } }, read), null, 'a query can reach anything, so it has no single resource');
});
