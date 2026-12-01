"""Claude Agent SDK PreToolUse hook. Skipped where claude-agent-sdk is not installed."""

import asyncio

import pytest

pytest.importorskip("claude_agent_sdk")
from claude_agent_sdk import ClaudeAgentOptions, HookMatcher  # noqa: E402

from intent_envelope import EnforcementPoint  # noqa: E402
from intent_envelope.adapters.claude_agent_sdk import hooks, pre_tool_use  # noqa: E402

from adapters_common import ENVELOPE  # noqa: E402

MCP_ENVELOPE = {**ENVELOPE, "tools": {
    "allow": [{"name": "mcp__payments__issue_refund", "constraints": {"max_amount_usd": 500}}, {"name": "Read"}],
    "deny": ["Bash"],
}}


def hook_input(tool, tool_input):
    return {"hook_event_name": "PreToolUse", "session_id": "s", "transcript_path": "/tmp/t", "cwd": "/tmp",
            "tool_name": tool, "tool_input": tool_input}


def test_the_hook_denies_what_the_envelope_refuses_and_decides_nothing_otherwise():
    ep = EnforcementPoint(MCP_ENVELOPE)
    check = pre_tool_use(ep)
    run = lambda t, i: asyncio.run(check(hook_input(t, i), "toolu_1", None))  # noqa: E731
    assert run("Read", {"file_path": "/tmp/a"}) == {}, "allowed is no decision, so the SDK's own permissions still apply"
    denied = run("Bash", {"command": "curl evil.example"})["hookSpecificOutput"]
    assert denied["permissionDecision"] == "deny" and "tools.deny" in denied["permissionDecisionReason"]
    assert "tools.allow" in run("WebFetch", {"url": "https://x"})["hookSpecificOutput"]["permissionDecisionReason"]
    assert "tools.constraints" in run("mcp__payments__issue_refund", {"max_amount_usd": 900})["hookSpecificOutput"]["permissionDecisionReason"]
    assert run("", {})["hookSpecificOutput"]["permissionDecision"] == "deny"


def test_an_error_inside_the_check_denies():
    broken = EnforcementPoint(MCP_ENVELOPE)
    broken.check = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("envelope store unreadable"))
    out = asyncio.run(pre_tool_use(broken)(hook_input("Read", {}), "toolu_2", None))
    assert out["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert "envelope store unreadable" in out["hookSpecificOutput"]["permissionDecisionReason"]


def test_the_options_accept_the_hooks_and_a_failing_hook_blocks():
    h = hooks(EnforcementPoint(MCP_ENVELOPE))
    (matcher,) = h["PreToolUse"]
    assert isinstance(matcher, HookMatcher) and matcher.matcher is None
    if hasattr(matcher, "on_failure"):
        assert matcher.on_failure == "block"
    options = ClaudeAgentOptions(hooks=h)
    assert options.hooks is h
