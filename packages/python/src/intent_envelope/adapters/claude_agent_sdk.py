"""Claude Agent SDK: a PreToolUse hook that refuses what the envelope refuses.

    from claude_agent_sdk import ClaudeAgentOptions
    from intent_envelope.adapters.claude_agent_sdk import hooks

    options = ClaudeAgentOptions(hooks=hooks(ep), allowed_tools=[...])

The hook runs before every tool call, built-in and MCP alike. Tool names are the SDK's:
`Bash`, `Write`, `WebFetch`, and `mcp__<server>__<tool>` for MCP tools, so write the
envelope's tools.allow in those names.

A refused call is denied with the reason, which Claude sees. An allowed call is passed on
with no decision, not with "allow": the envelope says what is permitted, and it should
not switch off the SDK's own permission checks for a call they would stop. An error
inside the check denies the call, and where the SDK supports it the hook is registered
with on_failure "block", so a hook that fails or times out does not let the call run.

Another PreToolUse hook can rewrite a tool's input (updatedInput). Do not pair this one
with a hook that does, or the call that runs may not be the call that was checked.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from ..enforce import EnforcementPoint
from ._core import Approver, adecide

__all__ = ["hooks", "pre_tool_use"]


def pre_tool_use(ep: EnforcementPoint, approve: Optional[Approver] = None) -> Any:
    async def check(input_data: Dict[str, Any], tool_use_id: Optional[str], context: Any) -> Dict[str, Any]:
        tool = input_data.get("tool_name")
        if not isinstance(tool, str) or not tool:
            return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                           "permissionDecisionReason": "Not run: no tool name to check against the intent envelope."}}
        try:
            v = await adecide(ep, tool, input_data.get("tool_input") or {}, approve)
        except Exception as e:  # a hook that throws must not let the call through
            return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                           "permissionDecisionReason": f"Not run: the intent envelope check failed: {e}"}}
        if v.allowed:
            return {}
        return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                       "permissionDecisionReason": v.message}}

    return check


def hooks(ep: EnforcementPoint, approve: Optional[Approver] = None) -> Dict[str, List[Any]]:
    """The `hooks` argument for ClaudeAgentOptions."""
    from claude_agent_sdk import HookMatcher

    check = pre_tool_use(ep, approve)
    try:
        matcher = HookMatcher(matcher=None, hooks=[check], on_failure="block")
    except TypeError:
        # Older SDKs have no on_failure. The hook catches its own errors and denies, so
        # the only thing lost is blocking on a hook timeout.
        matcher = HookMatcher(matcher=None, hooks=[check])
    return {"PreToolUse": [matcher]}
