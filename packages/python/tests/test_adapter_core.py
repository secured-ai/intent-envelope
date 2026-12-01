"""The shared decision every framework adapter uses. No framework needed."""

import asyncio

from intent_envelope import EnforcementPoint
from intent_envelope.adapters import adecide, decide

from adapters_common import ENVELOPE


def test_allow_deny_and_escalate_without_an_approver():
    ep = EnforcementPoint(ENVELOPE)
    assert decide(ep, "lookup_order", {"order": "A-1"}).allowed
    v = decide(ep, "customer_export", {})
    assert not v.allowed and "tools.deny" in v.message
    v = decide(ep, "issue_refund", {"max_amount_usd": 300})
    assert not v.allowed and "needs approval from finance-lead" in v.message.replace("this call needs", "needs")
    assert ep.state.tool_calls_made == 1, "only the allowed call spent the budget"


def test_an_approval_lets_an_escalated_call_run_and_counts_it():
    ep = EnforcementPoint(ENVELOPE)
    seen = []
    v = decide(ep, "issue_refund", {"max_amount_usd": 300}, approve=lambda d: seen.append(d.escalate_to) or True)
    assert v.allowed and seen == ["finance-lead"]
    assert ep.state.tool_calls_made == 1


def test_anything_but_true_from_the_approver_refuses():
    ep = EnforcementPoint(ENVELOPE)
    for answer in (False, None, "yes", 1):
        assert not decide(ep, "issue_refund", {"max_amount_usd": 300}, approve=lambda d, a=answer: a).allowed

    def broken(d):
        raise RuntimeError("approvals service down")

    assert not decide(ep, "issue_refund", {"max_amount_usd": 300}, approve=broken).allowed

    async def async_yes(d):
        return True

    assert not decide(ep, "issue_refund", {"max_amount_usd": 300}, approve=async_yes).allowed, \
        "an async approver cannot answer a synchronous framework"
    assert asyncio.run(adecide(ep, "issue_refund", {"max_amount_usd": 300}, approve=async_yes)).allowed
    assert ep.state.tool_calls_made == 1


def test_a_denial_is_never_offered_to_the_approver():
    ep = EnforcementPoint(ENVELOPE)
    asked = []
    v = decide(ep, "issue_refund", {"max_amount_usd": 900}, approve=lambda d: asked.append(d) or True)
    assert not v.allowed and asked == []
    assert "tools.constraints" in v.message
