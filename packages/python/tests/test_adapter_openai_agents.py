"""OpenAI Agents SDK function tools. Skipped where openai-agents is not installed."""

import asyncio
import json

import pytest

pytest.importorskip("agents")
from agents import Agent, FunctionTool, WebSearchTool, function_tool, tool_input_guardrail, ToolGuardrailFunctionOutput  # noqa: E402
from agents.tool_context import ToolContext  # noqa: E402
from agents.tool_guardrails import ToolInputGuardrailData  # noqa: E402

from intent_envelope import EnforcementPoint  # noqa: E402
from intent_envelope.adapters.openai_agents import guard_tools  # noqa: E402

from adapters_common import ENVELOPE  # noqa: E402


@function_tool
def issue_refund(order: str, max_amount_usd: float) -> str:
    """Refund an order."""
    return f"refunded {order}"


@tool_input_guardrail
def existing(data):
    return ToolGuardrailFunctionOutput.allow()


def run_guardrails(t: FunctionTool, args: dict):
    agent = Agent(name="refunds", tools=[t])
    ctx = ToolContext(context=None, tool_name=t.name, tool_call_id="call-1", tool_arguments=json.dumps(args))
    return [asyncio.run(g.run(ToolInputGuardrailData(context=ctx, agent=agent))) for g in t.tool_input_guardrails]


def test_every_function_tool_gets_the_envelope_guardrail_and_keeps_its_own():
    ep = EnforcementPoint(ENVELOPE)
    with_existing = issue_refund
    with_existing.tool_input_guardrails = [existing]
    (guarded,) = guard_tools(ep, [with_existing])
    assert [g.get_name() for g in guarded.tool_input_guardrails] == ["existing", "intent_envelope"]
    assert (guarded.name, guarded.params_json_schema) == (issue_refund.name, issue_refund.params_json_schema)

    ok = run_guardrails(guarded, {"order": "A-1", "max_amount_usd": 40})[-1]
    assert ok.behavior["type"] == "allow"
    refused = run_guardrails(guarded, {"order": "A-2", "max_amount_usd": 900})[-1]
    assert refused.behavior["type"] == "reject_content"
    assert "tools.constraints" in refused.behavior["message"]
    assert [d.rule for d in ep.decisions] == ["allow", "tools.constraints"]


def test_a_hosted_tool_cannot_be_guarded_so_it_is_refused():
    with pytest.raises(TypeError, match="Hosted tools run on OpenAI's side"):
        guard_tools(EnforcementPoint(ENVELOPE), [WebSearchTool()])
