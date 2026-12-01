# Intent Envelope

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/secured-ai/intent-envelope/badge)](https://scorecard.dev/viewer/?uri=github.com/secured-ai/intent-envelope)
[![CI](https://github.com/secured-ai/intent-envelope/actions/workflows/ci.yml/badge.svg)](https://github.com/secured-ai/intent-envelope/actions/workflows/ci.yml)

**Your agent was not hacked. It was told what to do, just not by you.**

An agent reads documents, tickets, web pages and tool output. Any of them can contain
instructions. Over a long task the goal you gave and the goal the agent is pursuing can
separate, and nothing in a typical stack can tell the difference at the moment a tool
call is made.

An intent envelope is a short, versioned, reviewable declaration of what an agent is
for: which tools it may call, which data it may touch, who it may contact, what it may
spend, and which actions always need a named human. It is written before the agent runs
and enforced in code at every tool call, so the boundary does not depend on the model
behaving.

```json
{
  "intent_envelope": "0.1",
  "id": "crm-enrichment-agent",
  "purpose": "Research a named prospect from public sources and update that prospect's CRM record.",
  "principal": { "agent_identity": "enrichment-agent", "on_behalf_of": "revenue-operations" },
  "tools": {
    "allow": [
      { "name": "web_research", "constraints": { "max_queries": 12 } },
      { "name": "crm_write", "constraints": { "objects": ["contact"], "create_records": false } }
    ],
    "deny": ["send_email", "send_message", "delete_record"]
  },
  "limits": { "max_tool_calls": 150, "max_spend_usd": 8 },
  "escalate": [{ "when": "research.source_contains_instructions", "to": "revops-owner" }],
  "on_no_response": "deny"
}
```

A web page telling that agent to email its findings somewhere is not refused because a
model recognised the trick. It is refused because `send_email` was never in the envelope,
and the page saying so trips an escalation to a named human.

## What is here

| Path | What it is |
| --- | --- |
| `spec/v0.1.md` | The specification. One page. |
| `spec/v0.2.md` | The 0.2 draft: egress, credentials, processors, task scope, bounds on established facts, signed amendments and component admission. Every 0.1 envelope is unchanged under it. |
| `schema/intent-envelope-0.1.json`, `schema/intent-envelope-0.2.json` | JSON Schemas, published at `https://securedai.org/schemas/intent-envelope/<version>.json` |
| `examples/` | Worked envelopes from three real engagements, anonymized |
| `conformance/valid`, `conformance/invalid` | Envelopes that must validate, and envelopes that must not |
| `conformance/decisions/` | Proposed calls, and what an enforcement point must decide about each |
| `conformance/amendments/`, `conformance/components/` | 0.2: proposed revisions an implementation must accept or refuse, and component manifests it must admit or refuse |
| `packs/` | Policy packs: an egress and metadata baseline, incident response runbooks for agents, and envelopes for coding, helpdesk and security triage agents |
| `packages/python/` | The `intent-envelope` validator, evaluator and enforcement point |
| `packages/typescript/` | The same three in TypeScript, with no runtime dependencies |
| `packages/mcp-proxy/` | `intent-envelope-mcp`: enforces an envelope on an MCP server, in the wire protocol |
| `tools/cross-check.mjs` | Runs both implementations over every decision case and diffs the answers |
| `examples/demo_poisoned_document.py` | A runnable demo: an agent reads a poisoned invoice and is refused |

## Try it

Check that an envelope is well formed:

```
pip install intent-envelope
intent-envelope validate examples/crm-enrichment-agent.json
```

Enforce one at the tool-call boundary. `guard` wraps an existing tool-call function,
including an MCP client's, so the check happens before the call rather than after:

```python
from intent_envelope import EnforcementPoint, Refused

point = EnforcementPoint(envelope)
call_tool = point.guard(mcp_session.call_tool)

try:
    await call_tool("send_email", {"to": "someone@elsewhere.example"})
except Refused as refusal:
    print(refusal.decision.rule)    # recipients
    print(refusal.decision.detail)  # someone@elsewhere.example is not on recipients.allow

point.ledger()   # every decision, refused as well as allowed
```

See what that looks like against an actual prompt injection:

```
python examples/demo_poisoned_document.py
```

The agent in that demo believes the document every time. Nothing detects the injection,
and no prompt asks the model to be careful. The exfiltration and the payment are
refused anyway, because the envelope never granted them.

## In TypeScript

```
npm install intent-envelope
```

```ts
import { EnforcementPoint, Refused } from 'intent-envelope';

const point = new EnforcementPoint(envelope);
const callTool = point.guard(mcpSession.callTool);

try {
  await callTool('send_email', { to: 'someone@elsewhere.example' });
} catch (error) {
  if (error instanceof Refused) {
    error.decision.rule;   // 'recipients'
    error.decision.detail; // someone@elsewhere.example is not on recipients.allow
  }
}
```

Same nine-step evaluation order, same decisions, no runtime dependencies. Both
implementations run the same case files in `conformance/decisions/`, and
`node tools/cross-check.mjs` runs the two over every case and diffs the answers.

Each package passing its own suite proves only that it agrees with itself. That script
proves the two agree with each other, which is what the specification actually claims:
an envelope means the same thing whichever enforcement point reads it.

## On an MCP server, with no code changes

`guard` above needs a line in your agent. This needs none: your client launches the
proxy instead of the server, and every tool call crosses a process the agent cannot
argue with.

```sh
npm install -g intent-envelope-mcp
intent-envelope-mcp --envelope ./ap-agent.json -- npx -y @acme/invoice-mcp
```

```
your agent  ──►  intent-envelope-mcp  ──►  the MCP server
                 (decides, then forwards or refuses)
```

A refused call is never written to the server's stdin. See it against a prompt injection,
where the agent believes the document completely and is refused anyway:

```sh
node packages/mcp-proxy/demo/poisoned-invoice.mjs
```

Details and the honest list of what it does not do are in
[`packages/mcp-proxy/README.md`](packages/mcp-proxy/README.md).

## In an agent framework

The Python package has an adapter for each of five frameworks. Each one decides every
call with an `EnforcementPoint` at the place the framework runs a tool, with the
arguments the tool will actually run with, and tells the agent why a refused call did not
run. None of the frameworks is a dependency: an adapter imports its framework only when
you use it.

```python
from intent_envelope import EnforcementPoint
ep = EnforcementPoint(envelope)

# LangGraph: every tool a ToolNode holds, sync or async
from intent_envelope.adapters.langgraph import guard_tool_node
node = ToolNode(tools, **guard_tool_node(ep))

# CrewAI: at the tool itself, after any hook that might rewrite its input
from intent_envelope.adapters.crewai import guard_tools
agent = Agent(role="Refunds", goal="...", backstory="...", tools=guard_tools(ep, tools))

# AutoGen (autogen-agentchat 0.4 and later): same name, description and schema
from intent_envelope.adapters.autogen import guard_tools
agent = AssistantAgent("refunds", model_client=client, tools=guard_tools(ep, tools))

# OpenAI Agents SDK: a tool input guardrail on every function tool
from intent_envelope.adapters.openai_agents import guard_tools
agent = Agent(name="refunds", tools=guard_tools(ep, tools))

# Claude Agent SDK: a PreToolUse hook covering built-in and MCP tools
from intent_envelope.adapters.claude_agent_sdk import hooks
options = ClaudeAgentOptions(hooks=hooks(ep))
```

What they hold to:

- **A refused call never runs.** LangGraph gets an error `ToolMessage`, CrewAI and the
  OpenAI Agents SDK return the reason as the tool's result, AutoGen raises, and the
  Claude Agent SDK denies the call with the reason.
- **An escalation is refused unless you can get an answer.** Pass `approve=`, a function
  given the decision that returns `True` only once the named person approved (it may be
  async). Anything else, including an exception, refuses.
- **Parallel calls cannot overrun a limit.** LangGraph runs a node's calls in a thread
  pool, so deciding a call and counting it against `max_tool_calls` is one locked step.
- **What cannot be guarded is refused, not passed through.** The OpenAI SDK's hosted
  tools run on OpenAI's side, so `guard_tools` refuses them.
- **The Claude hook does not grant anything.** An allowed call gets no decision, so the
  SDK's own permission checks still apply, and an error in the check denies.

Two things to know. Tool names are the framework's: in the Claude Agent SDK an MCP tool
is `mcp__<server>__<tool>`. And a hook that rewrites a tool's input after the check
(another Claude `PreToolUse` hook returning `updatedInput`) means the call that runs is
not the call that was checked, so do not pair the two. CI runs each adapter against the
latest release of its framework.

## The examples

Each one is drawn from an engagement published at https://securedai.org/case-studies,
anonymized and reduced to the envelope the remediated architecture enforces.

- **`fintech-support-chatbot`** — a customer support chatbot that had direct access to
  financial and identity PII. The envelope pins every lookup to the authenticated
  customer, so account access is enforced at the query layer rather than asked for in a
  system prompt.
- **`healthcare-policy-rag`** — an internal RAG system where over twenty source documents
  had no permission enforcement at the index. The envelope requires query-time source
  ACL checks on retrieval, and escalates rather than answering when that check cannot run.
- **`crm-enrichment-agent`** — an agent with standing access to research tools, CRM
  read and write, and outbound senders. The envelope removes the senders entirely,
  caps what may be written, and escalates when a researched page turns out to contain
  instructions.

## Bounding what a call does, not what it says

A constraint on an argument bounds the agent's description of the call. A refund tool that
takes a charge id passes `"max_amount_usd": 500` without stating an amount at all. In 0.2 a
grant can bound the facts the enforcement point established instead:

```json
{ "name": "issue_refund",
  "constraints": { "max_amount_usd": 500 },
  "facts": { "amount_usd": { "max": 500 }, "currency": "usd" } }
```

The evaluator reads those from `call.facts`, never from the arguments, and a bounded fact
nobody established is a deny (`tools.facts`). Supervisor Check fills `call.facts` from its
connectors, so a grant like this holds a refund to what the charge is actually worth.

## Status

Version 0.1 is a draft we are implementing against, and 0.2 is a draft on top of it: an
envelope opts in by declaring `"intent_envelope": "0.2"`, and both packages validate and
evaluate either version. Verifying a signed amendment in Python needs
`pip install intent-envelope[signing]`. The schema may change before 1.0, and the spec
lists what we have deliberately left open: `data` addressing, the names of established facts,
and the `escalate.when` expression syntax are supplied by the deployment, and the
enforcement point takes both as arguments rather than guessing. If you are building
agents and any of it is wrong for your deployment, open an issue. That is more useful to
us than agreement.

## Why this is open

The envelope is only worth anything if more than one vendor enforces it, so the spec and
the reference implementation are free and will stay that way under the licenses below.
SecuredAI builds the enforcement and governance around it: https://securedai.org/products

The architecture this belongs to is published in full at
https://securedai.org/architecture

## License

The specification text is CC-BY-4.0. The code is Apache-2.0. See `LICENSE` and
`LICENSE-SPEC`.
