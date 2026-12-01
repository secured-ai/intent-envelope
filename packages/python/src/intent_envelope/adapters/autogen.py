"""AutoGen (autogen-agentchat 0.4 and later): a tool that checks before it runs.

    from intent_envelope.adapters.autogen import guard_tools

    agent = AssistantAgent("refunds", model_client=client, tools=guard_tools(ep, [refund_tool]))

Each tool is wrapped in one that has the same name, description and argument schema, so
the model sees no difference. A refused call raises, which AutoGen returns to the model
as an error result, and the wrapped tool never runs.
"""

from __future__ import annotations

from typing import Any, List, Optional

from ..enforce import EnforcementPoint
from ._core import Approver, adecide

__all__ = ["guard_tools", "Refused"]


class Refused(PermissionError):
    """A call the envelope refused. The message is what the model is told."""


def guard_tools(ep: EnforcementPoint, tools: List[Any], approve: Optional[Approver] = None) -> List[Any]:
    from autogen_core.tools import BaseTool, FunctionTool

    class GuardedTool(BaseTool):  # type: ignore[misc, valid-type]
        def __init__(self, inner: Any):
            super().__init__(inner.args_type(), inner.return_type(), inner.name, inner.description,
                             strict=getattr(inner, "_strict", False))
            self._inner = inner

        async def run(self, args: Any, cancellation_token: Any) -> Any:
            arguments = args.model_dump() if hasattr(args, "model_dump") else dict(args)
            v = await adecide(ep, self.name, arguments, approve)
            if not v.allowed:
                raise Refused(v.message)
            return await self._inner.run(args, cancellation_token)

        def return_value_as_string(self, value: Any) -> str:
            return self._inner.return_value_as_string(value)

    out = []
    for t in tools:
        if callable(t) and not isinstance(t, BaseTool):
            t = FunctionTool(t, description=(t.__doc__ or t.__name__).strip())
        if not isinstance(t, BaseTool):
            raise TypeError(f"{t!r} is not an AutoGen tool, so it cannot be guarded")
        out.append(GuardedTool(t))
    return out
