// Every policy pack with a cases.json decides its own cases as stated. The Python
// suite runs the same files, so a pack means the same thing in both.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { evaluate, type Envelope } from '../src/evaluate.ts';
import { validate } from '../src/validate.ts';

const PACKS = new URL('../../../packs/', import.meta.url).pathname;
const packs = readdirSync(PACKS).filter(p => existsSync(join(PACKS, p, 'cases.json')));

test('there are packs with cases to check', () => assert.ok(packs.length >= 3));

for (const pack of packs) {
  const spec = JSON.parse(readFileSync(join(PACKS, pack, 'cases.json'), 'utf8'));
  const envelope = JSON.parse(readFileSync(join(PACKS, pack, spec.envelope), 'utf8')) as Envelope;
  test(`${pack}: the envelope is valid 0.2`, () => assert.doesNotThrow(() => validate(envelope)));
  for (const c of spec.cases) {
    test(`${pack}: ${c.name}`, () => {
      const d = evaluate(envelope, c.call, c.state);
      assert.deepEqual({ result: d.result, rule: d.rule }, c.expect, d.detail);
    });
  }
}
