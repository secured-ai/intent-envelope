# Security operations triage agents

A starting envelope for an agent that triages security alerts. It investigates and
proposes; a named analyst decides. Intent Envelope 0.2.

This pack is drawn from the briefings, not from a client engagement. Treat it as a
reviewed starting point.

Three briefings asked for it:

- **No regulated tester lets AI act on its own** (CREST). In regulated penetration
  testing a named human holds execution authority and the scope is agreed first.
- **The agent writes the control. Something else decides it runs** (OpenAI and Cisco,
  Shirudo). A model may write a control. Something that is not the model decides
  whether it runs.
- **Hundreds of denials. One success is the incident** (Arctic Wolf). The signal was in
  the refusals, so refusals need to be recorded as carefully as grants.

## What it does

`envelope.json`:

| Block | What it does |
| --- | --- |
| `tools.allow` | Read alerts, query the SIEM, enrich indicators, open cases, and propose containment or detection rules |
| `tools.deny` | No isolating hosts, disabling accounts, deleting alerts or closing cases as benign |
| `amendment.protected_tools` | Applying a detection rule, changing the envelope or changing SIEM retention is changing the controls, which the agent may never do |
| `egress` | Named threat intelligence sources only, with the metadata and internal ranges refused |
| `escalate` | Every proposal goes to the analyst on call, and is refused if nobody answers in 30 minutes |

`cases.json` holds the decisions the pack is meant to make, run by both test suites.

## What it cannot do on its own

- **A proposal is not an action.** Make sure `propose_containment` writes a proposal
  and nothing else. If it can also act, it is `isolate_host` under another name.
- **Record the refusals.** Run this behind Supervisor Check with the Agent Action Ledger,
  so the proposals it was refused are on the record as well as the ones that ran.
- **The sources are examples.** Replace the two threat intelligence hosts with the ones
  you license.
