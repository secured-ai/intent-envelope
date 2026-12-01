"""What every adapter shares: decide a call, and say what the agent is told.

An adapter is only the place a framework lets something run before a tool does. The
decision is the EnforcementPoint's, and is the same whichever framework asked.

Escalation: a framework has no person to ask, so by default an escalated call is
refused and the agent is told who it needed. Pass `approve`, a function given the
Decision that returns True only once the named person has approved, to wait for one.
It may be async. Anything but True, or an exception, refuses.
"""

from __future__ import annotations

import inspect
import threading
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, Optional, Union

from ..enforce import EnforcementPoint
from ..evaluate import ALLOW, ESCALATE, Decision

Approver = Callable[[Decision], Union[bool, Awaitable[bool]]]


@dataclass
class Verdict:
    allowed: bool
    decision: Decision
    #: What the agent is told when the call is refused. Empty when it is allowed.
    message: str = ""


def _refusal(d: Decision) -> str:
    if d.result == ESCALATE:
        return (f"Not run: this call needs approval from {d.escalate_to} under the intent "
                f"envelope ({d.detail}), and none was given.")
    return f"Not run: the intent envelope refused this call ({d.rule}: {d.detail})."


_LOCKS_GUARD = threading.Lock()


def _lock(ep: EnforcementPoint) -> threading.Lock:
    # Frameworks run tool calls in parallel (LangGraph's ToolNode uses a thread pool).
    # Deciding a call and counting it against max_tool_calls has to be one step, or
    # two calls that each see 9 of 10 both run.
    with _LOCKS_GUARD:
        lock = getattr(ep, "_adapter_lock", None)
        if lock is None:
            lock = threading.Lock()
            ep._adapter_lock = lock  # type: ignore[attr-defined]
        return lock


def _count(ep: EnforcementPoint, d: Decision) -> None:
    # An approved escalation is a call that runs, so it spends the run's budget exactly
    # as an allow does in EnforcementPoint.check.
    ep.state.tool_calls_made += 1
    ep.state.spend_usd += d.call.estimated_cost_usd
    ep.state.recipients_contacted += len(d.call.recipients)


def decide(ep: EnforcementPoint, tool: str, arguments: Optional[Dict[str, Any]],
           approve: Optional[Approver] = None) -> Verdict:
    """For frameworks that call tools synchronously."""
    with _lock(ep):
        d = ep.check(tool, dict(arguments or {}))
    if d.result == ALLOW:
        return Verdict(True, d)
    if d.result == ESCALATE and approve is not None:
        try:
            ok = approve(d)
            if inspect.isawaitable(ok):
                getattr(ok, "close", lambda: None)()      # never awaited, so close it
                raise TypeError("approve returned an awaitable where a synchronous answer was needed")
        except Exception:
            ok = False
        if ok is True:
            with _lock(ep):
                _count(ep, d)
            return Verdict(True, d)
    return Verdict(False, d, _refusal(d))


async def adecide(ep: EnforcementPoint, tool: str, arguments: Optional[Dict[str, Any]],
                  approve: Optional[Approver] = None) -> Verdict:
    """For frameworks that call tools asynchronously. `approve` may be async."""
    with _lock(ep):
        d = ep.check(tool, dict(arguments or {}))
    if d.result == ALLOW:
        return Verdict(True, d)
    if d.result == ESCALATE and approve is not None:
        try:
            ok = approve(d)
            if inspect.isawaitable(ok):
                ok = await ok
        except Exception:
            ok = False
        if ok is True:
            with _lock(ep):
                _count(ep, d)
            return Verdict(True, d)
    return Verdict(False, d, _refusal(d))
