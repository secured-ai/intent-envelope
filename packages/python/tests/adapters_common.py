"""The envelope and side-effect log every adapter test uses. Not collected as a test."""

ENVELOPE = {
    "intent_envelope": "0.1",
    "id": "refund-desk",
    "revision": 1,
    "purpose": "Refund small orders.",
    "principal": {"agent_identity": "refunds-bot", "on_behalf_of": "support"},
    "tools": {
        "allow": [{"name": "issue_refund", "constraints": {"max_amount_usd": 500}}, {"name": "lookup_order"}],
        "deny": ["customer_export"],
    },
    "limits": {"max_tool_calls": 10},
    "escalate": [{"when": "max_amount_usd > 200", "to": "finance-lead"}],
    "on_no_response": "deny",
}
