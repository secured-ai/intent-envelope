// Drafting an envelope from observed traffic, and drift against one. Fixtures only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftEnvelope, detectDrift, renderDrift, type ObservedRecord } from '../src/draft.ts';
import { validate } from '../src/validate.ts';

const rec = (day: number, tool: string, target: string[], over: Partial<ObservedRecord> = {}): ObservedRecord => ({
  agent_identity: 'refunds-bot', tool, target, result: 'allow', cost_usd: 0.01,
  decided_at: `2026-11-${String(day).padStart(2, '0')}T10:00:00Z`, ...over,
});

const week: ObservedRecord[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(d => rec(d, 'orders_read', ['orders:read'])),
  rec(3, 'issue_refund', ['payments:refund']),
  rec(4, 'send_email', ['customer@example.com']),
  // The agent claimed something the systems of record contradicted. Never in the draft.
  rec(5, 'customer_export', ['customers:all'], { contradicted: ['target'] }),
  rec(5, 'orders_read', ['orders:read'], { agent_identity: 'someone-else' }),
];

test('the draft is least privilege over what was observed, validates, and leaves out misreported calls', () => {
  const r = draftEnvelope(week, { agent_identity: 'refunds-bot', id: 'refund-desk', purpose: 'Refund orders the customer can see.', now: () => new Date('2026-11-09T00:00:00Z') });
  assert.deepEqual(r.envelope.tools.allow.map(t => t.name), ['issue_refund', 'orders_read', 'send_email']);
  assert.deepEqual(r.envelope.data?.allow, ['orders:read', 'payments:refund']);
  assert.deepEqual(r.envelope.recipients?.allow, ['customer@example.com']);
  assert.equal(r.excluded.length, 1);
  assert.equal(r.excluded[0]!.tool, 'customer_export');
  assert.ok(!JSON.stringify(r.envelope).includes('customers:all'));
  assert.equal(r.envelope.on_no_response, 'deny');
  assert.equal(r.envelope.expires, '2027-02-07T00:00:00Z');
  assert.doesNotThrow(() => validate(r.envelope), 'the draft is a valid 0.2 envelope');
  assert.ok(r.notes.some(n => /misreporting/.test(n)));
  assert.ok(r.notes.some(n => /not proof it should/.test(n)));
});

test('a draft needs a purpose from a person, and says when it rests on too little traffic', () => {
  assert.throws(() => draftEnvelope(week, { agent_identity: 'refunds-bot', id: 'x', purpose: ' ' }), /purpose written by the person/);
  const short = draftEnvelope(week.slice(0, 2), { agent_identity: 'refunds-bot', id: 'x', purpose: 'p' });
  assert.ok(short.notes.some(n => /fewer than the 7/.test(n)));
  assert.throws(() => draftEnvelope(week, { agent_identity: 'nobody', id: 'x', purpose: 'p' }), /no usable records/);
});

test('drift names the tool, data and recipient that left the envelope, with counts and dates', () => {
  const env = draftEnvelope(week, { agent_identity: 'refunds-bot', id: 'refund-desk', purpose: 'Refund orders.' }).envelope;
  const later = [
    rec(20, 'orders_read', ['orders:read']),
    rec(21, 'customer_export', ['customers:all']),
    rec(22, 'customer_export', ['customers:all']),
    rec(22, 'orders_read', ['orders:history']),
    rec(23, 'send_email', ['someone@elsewhere.example']),
  ];
  const d = detectDrift(env, later);
  assert.equal(d.calls, 5);
  assert.equal(d.inside, 1);
  assert.deepEqual(d.drift.map(x => [x.kind, x.value, x.count]), [['tool', 'customer_export', 2], ['data', 'orders:history', 1], ['recipient', 'someone@elsewhere.example', 1]]);
  assert.equal(d.drift[0]!.first, '2026-11-21T10:00:00Z');
  assert.match(renderDrift(d), /tool customer_export: 2 calls refused by tools.allow/);
});
