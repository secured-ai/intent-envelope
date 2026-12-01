"""LangGraph: decide every call a ToolNode makes.

    from langgraph.prebuilt import ToolNode
    from intent_envelope.adapters.langgraph import guard_tool_node

    node = ToolNode(tools, **guard_tool_node(ep))

Uses ToolNode's wrap_tool_call and awrap_tool_call, so it covers every tool the node
holds, sync or async, and sees the arguments the node is about to run the tool with. A
refused call comes back to the model as an error ToolMessage and the tool never runs.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, Optional

from ..enforce import EnforcementPoint
from ._core import Approver, adecide, decide

__all__ = ["guard_tool_node"]


def _refused(call: Dict[str, Any], message: str) -> Any:
    from langchain_core.messages import ToolMessage

    return ToolMessage(content=message, tool_call_id=call.get("id") or "", name=call.get("name"), status="error")


def guard_tool_node(ep: EnforcementPoint, approve: Optional[Approver] = None) -> Dict[str, Callable]:
    """Keyword arguments for ToolNode: wrap_tool_call and awrap_tool_call."""

    def wrap(request: Any, execute: Callable) -> Any:
        call = request.tool_call
        v = decide(ep, call["name"], call.get("args"), approve)
        return execute(request) if v.allowed else _refused(call, v.message)

    async def awrap(request: Any, execute: Callable) -> Any:
        call = request.tool_call
        v = await adecide(ep, call["name"], call.get("args"), approve)
        return await execute(request) if v.allowed else _refused(call, v.message)

    return {"wrap_tool_call": wrap, "awrap_tool_call": awrap}
