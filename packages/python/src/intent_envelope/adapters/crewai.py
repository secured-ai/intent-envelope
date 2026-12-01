"""CrewAI: decide every call a tool makes, at the tool.

    from intent_envelope.adapters.crewai import guard_tools

    agent = Agent(role=..., tools=guard_tools(ep, [RefundTool(), lookup]))

Wraps each tool's own run method rather than registering a before_tool_call hook.
CrewAI lets a before hook change the tool's input in place, so a hook that runs after
this one could change a call that was already approved. At the tool, the check sees the
arguments it is about to run with, defaults filled in, whatever ran before it. A refused
call returns the reason to the agent as the tool's output, and the tool does not run.
"""

from __future__ import annotations

import inspect
from typing import Any, List, Optional

from ..enforce import EnforcementPoint
from ._core import Approver, adecide, decide

__all__ = ["guard_tools"]


def _wrap(fn: Any, name: str, ep: EnforcementPoint, approve: Optional[Approver]) -> Any:
    sig = inspect.signature(fn)

    def arguments(args: tuple, kwargs: dict) -> dict:
        # Name positional arguments and fill defaults, so the envelope sees exactly what runs.
        try:
            bound = sig.bind(*args, **kwargs)
            bound.apply_defaults()
            return {k: v for k, v in bound.arguments.items() if k != "self"}
        except TypeError:
            return dict(kwargs)

    if inspect.iscoroutinefunction(fn):
        async def guarded_async(*args: Any, **kwargs: Any) -> Any:
            v = await adecide(ep, name, arguments(args, kwargs), approve)
            return await fn(*args, **kwargs) if v.allowed else v.message

        return guarded_async

    def guarded(*args: Any, **kwargs: Any) -> Any:
        v = decide(ep, name, arguments(args, kwargs), approve)
        return fn(*args, **kwargs) if v.allowed else v.message

    return guarded


def _guard(tool: Any, ep: EnforcementPoint, approve: Optional[Approver]) -> Any:
    # A tool made with @tool runs its function directly, so that is what is wrapped. A
    # BaseTool subclass runs _run (and _arun, when it has its own). Exactly one of them
    # is wrapped, so each call is decided once.
    func = getattr(tool, "func", None)
    if callable(func):
        object.__setattr__(tool, "func", _wrap(func, tool.name, ep, approve))
        return tool
    object.__setattr__(tool, "_run", _wrap(tool._run, tool.name, ep, approve))
    arun = getattr(type(tool), "_arun", None)
    from crewai.tools import BaseTool

    if arun is not None and arun is not getattr(BaseTool, "_arun", None):
        object.__setattr__(tool, "_arun", _wrap(tool._arun, tool.name, ep, approve))
    return tool


def guard_tools(ep: EnforcementPoint, tools: List[Any], approve: Optional[Approver] = None) -> List[Any]:
    """The same tools, each checked against the envelope before it runs. Changes them in place."""
    for t in tools:
        if not hasattr(t, "_run") or not hasattr(t, "name"):
            raise TypeError(f"{t!r} is not a CrewAI tool, so it cannot be guarded")
    return [_guard(t, ep, approve) for t in tools]
