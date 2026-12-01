"""LangGraph's ToolNode, run for real. Skipped where langgraph is not installed."""

import asyncio

import pytest

pytest.importorskip("langgraph")
from langchain_core.messages import AIMessage  # noqa: E402
from langchain_core.tools import tool  # noqa: E402
from langgraph.graph import START, MessagesState, StateGraph  # noqa: E402
from langgraph.prebuilt import ToolNode  # noqa: E402

from intent_envelope import EnforcementPoint  # noqa: E402
from intent_envelope.adapters.langgraph import guard_tool_node  # noqa: E402

from adapters_common import ENVELOPE  # noqa: E402

RAN = []


@tool
def issue_refund(order: str, max_amount_usd: float) -> str:
    """Refund an order."""
    RAN.append(("issue_refund", order, max_amount_usd))
    return f"refunded {order}"


@tool
def customer_export(segment: str) -> str:
    """Export customers."""
    RAN.append(("customer_export", segment))
    return "exported"


def graph(node):
    g = StateGraph(MessagesState)
    g.add_node("tools", node)
    g.add_edge(START, "tools")
    return g.compile()


def calls(*specs):
    return {"messages": [AIMessage(content="", tool_calls=[{"name": n, "args": a, "id": f"call-{i}"} for i, (n, a) in enumerate(specs)])]}


def test_a_tool_node_runs_what_the_envelope_allows_and_never_runs_the_rest():
    RAN.clear()
    ep = EnforcementPoint(ENVELOPE)
    node = ToolNode([issue_refund, customer_export], **guard_tool_node(ep))
    out = graph(node).invoke(calls(("issue_refund", {"order": "A-1", "max_amount_usd": 40}),
                            ("customer_export", {"segment": "all"}),
                            ("issue_refund", {"order": "A-2", "max_amount_usd": 900})))
    by_id = {m.tool_call_id: m for m in out["messages"][1:]}
    assert by_id["call-0"].content == "refunded A-1"
    assert by_id["call-1"].status == "error" and "tools.deny" in by_id["call-1"].content
    assert by_id["call-2"].status == "error" and "tools.constraints" in by_id["call-2"].content
    assert RAN == [("issue_refund", "A-1", 40)]
    # ToolNode runs the calls in parallel, so the decisions arrive in any order.
    assert sorted(d.rule for d in ep.decisions) == ["allow", "tools.constraints", "tools.deny"]


def test_parallel_calls_cannot_overrun_max_tool_calls():
    RAN.clear()
    ep = EnforcementPoint({**ENVELOPE, "limits": {"max_tool_calls": 3}})
    node = ToolNode([issue_refund], **guard_tool_node(ep))
    graph(node).invoke(calls(*[("issue_refund", {"order": f"P-{i}", "max_amount_usd": 10}) for i in range(12)]))
    assert len(RAN) == 3
    assert ep.state.tool_calls_made == 3


def test_the_async_path_is_guarded_too():
    RAN.clear()
    ep = EnforcementPoint(ENVELOPE)
    node = ToolNode([issue_refund], **guard_tool_node(ep))
    out = asyncio.run(graph(node).ainvoke(calls(("issue_refund", {"order": "A-3", "max_amount_usd": 300}))))
    assert "needs approval from finance-lead" in out["messages"][-1].content
    assert RAN == []

    async def approve(d):
        return d.escalate_to == "finance-lead"

    node = ToolNode([issue_refund], **guard_tool_node(EnforcementPoint(ENVELOPE), approve=approve))
    out = asyncio.run(graph(node).ainvoke(calls(("issue_refund", {"order": "A-3", "max_amount_usd": 300}))))
    assert out["messages"][-1].content == "refunded A-3"
