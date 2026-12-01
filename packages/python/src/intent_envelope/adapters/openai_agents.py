"""OpenAI Agents SDK: a tool input guardrail on every function tool.

    from intent_envelope.adapters.openai_agents import guard_tools

    agent = Agent(name="refunds", tools=guard_tools(ep, [issue_refund, lookup_order]))

Adds a tool input guardrail, which the SDK runs before the tool with the arguments the
model sent. A refused call is rejected with the reason as the tool's result, and the tool
never runs. Guardrails already on a tool are kept.

Hosted tools (web search, file search, code interpreter, computer use) run on OpenAI's
side, where nothing local can stop them, so they are refused here rather than passed
through unguarded. Leave them out of a guarded agent, or name them in tools.deny.
"""

from __future__ import annotations

import dataclasses
import json
from typing import Any, List, Optional

from ..enforce import EnforcementPoint
from ._core import Approver, adecide

__all__ = ["guard_tools", "envelope_guardrail"]


def envelope_guardrail(ep: EnforcementPoint, approve: Optional[Approver] = None) -> Any:
    from agents import ToolGuardrailFunctionOutput, tool_input_guardrail

    @tool_input_guardrail(name="intent_envelope")
    async def check(data: Any) -> Any:
        ctx = data.context
        try:
            arguments = json.loads(ctx.tool_arguments or "{}")
        except ValueError:
            return ToolGuardrailFunctionOutput.reject_content(
                "Not run: the arguments are not JSON, so the intent envelope cannot check them.")
        if not isinstance(arguments, dict):
            arguments = {"input": arguments}
        v = await adecide(ep, ctx.tool_name, arguments, approve)
        if v.allowed:
            return ToolGuardrailFunctionOutput.allow(output_info={"rule": v.decision.rule})
        return ToolGuardrailFunctionOutput.reject_content(v.message, output_info=v.decision.record())

    return check


def guard_tools(ep: EnforcementPoint, tools: List[Any], approve: Optional[Approver] = None) -> List[Any]:
    from agents import FunctionTool

    guardrail = envelope_guardrail(ep, approve)
    out = []
    for t in tools:
        if not isinstance(t, FunctionTool):
            raise TypeError(
                f"{getattr(t, 'name', t)!r} is not a function tool. Hosted tools run on OpenAI's side, "
                "where the envelope cannot stop them, so a guarded agent cannot carry one")
        out.append(dataclasses.replace(t, tool_input_guardrails=[*(t.tool_input_guardrails or []), guardrail]))
    return out
