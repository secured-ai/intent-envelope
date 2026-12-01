"""CrewAI tools, run through CrewAI's own tool machinery. Skipped where crewai is not installed."""

import pytest

pytest.importorskip("crewai")
from crewai.tools import BaseTool, tool  # noqa: E402

from intent_envelope import EnforcementPoint  # noqa: E402
from intent_envelope.adapters.crewai import guard_tools  # noqa: E402

from adapters_common import ENVELOPE  # noqa: E402

RAN = []


class RefundTool(BaseTool):
    name: str = "issue_refund"
    description: str = "Refund an order."

    def _run(self, order: str, max_amount_usd: float = 900) -> str:
        RAN.append((order, max_amount_usd))
        return f"refunded {order}"


@tool("customer_export")
def customer_export(segment: str) -> str:
    """Export customers."""
    RAN.append(("export", segment))
    return "exported"


def test_crewai_tools_are_checked_with_the_arguments_they_run_with():
    RAN.clear()
    ep = EnforcementPoint(ENVELOPE)
    refund, export = guard_tools(ep, [RefundTool(), customer_export])
    assert refund.run(order="A-1", max_amount_usd=40) == "refunded A-1"
    # The default of 900 is filled in before the check, so leaving it out does not
    # sidestep the constraint.
    assert "tools.constraints" in refund.run(order="A-2")
    assert "tools.deny" in export.run(segment="all")
    # The structured tool an agent executes is built from the guarded tool.
    assert "tools.constraints" in refund.to_structured_tool().invoke({"order": "A-3", "max_amount_usd": 700})
    assert RAN == [("A-1", 40)]


def test_something_that_is_not_a_crewai_tool_is_refused():
    with pytest.raises(TypeError):
        guard_tools(EnforcementPoint(ENVELOPE), [lambda: None])
