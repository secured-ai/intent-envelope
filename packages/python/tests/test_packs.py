"""Every policy pack with a cases.json decides its own cases as stated, as in TypeScript."""
import json
import pathlib

import pytest

from intent_envelope.evaluate import Call, RunState, evaluate
from intent_envelope.validate import validate

PACKS = pathlib.Path(__file__).resolve().parents[3] / "packs"
CASES = []
for pack in sorted(p for p in PACKS.iterdir() if (p / "cases.json").exists()):
    spec = json.loads((pack / "cases.json").read_text())
    env = json.loads((pack / spec["envelope"]).read_text())
    for c in spec["cases"]:
        CASES.append(pytest.param(env, c, id=f"{pack.name}: {c['name']}"))


def test_there_are_packs():
    assert len({p.values[0]["id"] for p in CASES}) >= 3


@pytest.mark.parametrize("env,case", CASES)
def test_pack_case(env, case):
    validate(env)
    d = evaluate(env, Call(**case["call"]), RunState(**case["state"]))
    assert (d.result, d.rule) == (case["expect"]["result"], case["expect"]["rule"]), d.detail
