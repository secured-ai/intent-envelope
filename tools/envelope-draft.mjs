#!/usr/bin/env node
// Draft an envelope from observed traffic, or check traffic for drift.
//
//   node tools/envelope-draft.mjs draft --records <file.ndjson> --agent <identity> --id <envelope id> --purpose "<what it is for>" [--on-behalf-of <principal>] [--out draft.json]
//   node tools/envelope-draft.mjs drift --records <file.ndjson> --envelope <envelope.json>
//
// The records file is one JSON object per line: a decision record, the
// {"record","jws"} lines supervisor-check serve writes, or ledger entries from
// agent-action-ledger export --format ndjson. Run the supervisor in observe-only mode
// for at least seven days first.
//
// The draft is for a person to edit and sign. Nothing here applies it.
import { readFileSync, writeFileSync } from 'node:fs';
import { draftEnvelope, detectDrift, renderDrift } from '../packages/typescript/src/index.ts';

const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => { const i = rest.indexOf(`--${n}`); return i === -1 ? undefined : rest[i + 1]; };
const fail = (m) => { process.stderr.write(`${m}\n`); process.exit(2); };

const load = (path) => readFileSync(path, 'utf8').split('\n').filter((l) => l.trim()).map((l) => {
  const o = JSON.parse(l);
  return o.record && typeof o.record === 'object' ? o.record : o;
}).filter((r) => r && r.tool && r.decided_at);

if (cmd === 'draft') {
  const records = load(flag('records') ?? fail('--records is required'));
  const r = draftEnvelope(records, {
    agent_identity: flag('agent') ?? fail('--agent is required'),
    id: flag('id') ?? fail('--id is required'),
    purpose: flag('purpose') ?? fail('--purpose is required, in your words: the draft never invents one'),
    ...(flag('on-behalf-of') ? { on_behalf_of: flag('on-behalf-of') } : {}),
  });
  const json = JSON.stringify(r.envelope, null, 2) + '\n';
  if (flag('out')) writeFileSync(flag('out'), json); else process.stdout.write(json);
  process.stderr.write(`\nDraft from ${r.window.calls} calls over ${r.window.days} days. Read before signing:\n`);
  for (const n of r.notes) process.stderr.write(`  - ${n}\n`);
  for (const x of r.excluded) process.stderr.write(`    left out: ${x.decided_at} ${x.tool} (misreported ${x.contradicted.join(', ')})\n`);
} else if (cmd === 'drift') {
  const envelope = JSON.parse(readFileSync(flag('envelope') ?? fail('--envelope is required'), 'utf8'));
  const d = detectDrift(envelope, load(flag('records') ?? fail('--records is required')));
  process.stdout.write(renderDrift(d));
  process.exit(d.drift.length ? 1 : 0);
} else {
  fail('usage: node tools/envelope-draft.mjs draft|drift (see the comment at the top of this file)');
}
