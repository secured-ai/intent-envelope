"""AutoGen tools, run through run_json as an AssistantAgent does. Skipped where autogen is not installed."""

import asyncio

import pytest

pytest.importorskip("autogen_core")
from autogen_core import CancellationToken  # noqa: E402
from autogen_core.tools import FunctionTool  # noqa: E402

from intent_envelope import EnforcementPoint  # noqa: E402
from intent_envelope.adapters.autogen import Refused, guard_tools  # noqa: E402

from adapters_common import ENVELOPE  # noqa: E402

RAN = []


async def issue_refund(order: str, max_amount_usd: float) -> str:
    """Refund an order."""
    RAN.append((order, max_amount_usd))
    return f"refunded {order}"


def test_autogen_tools_keep_their_schema_and_refuse_before_running():
    RAN.clear()
    ep = EnforcementPoint(ENVELOPE)
    original = FunctionTool(issue_refund, description="Refund an order.")
    (guarded,) = guard_tools(ep, [original])
    assert guarded.schema == original.schema, "the model sees the same tool"
    token = CancellationToken()
    assert asyncio.run(guarded.run_json({"order": "A-1", "max_amount_usd": 40}, token)) == "refunded A-1"
    with pytest.raises(Refused, match="tools.constraints"):
        asyncio.run(guarded.run_json({"order": "A-2", "max_amount_usd": 900}, token))
    with pytest.raises(Refused, match="finance-lead"):
        asyncio.run(guarded.run_json({"order": "A-3", "max_amount_usd": 300}, token))
    assert RAN == [("A-1", 40)]


def test_a_plain_function_is_wrapped_and_guarded():
    RAN.clear()
    (guarded,) = guard_tools(EnforcementPoint(ENVELOPE), [issue_refund])
    assert guarded.name == "issue_refund"
    with pytest.raises(Refused):
        asyncio.run(guarded.run_json({"order": "A-4", "max_amount_usd": 900}, CancellationToken()))
    assert RAN == []
