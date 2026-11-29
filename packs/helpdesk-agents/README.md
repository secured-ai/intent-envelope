# IT and HR helpdesk agents

A starting envelope for an internal helpdesk agent that answers one employee's IT or HR
ticket. Intent Envelope 0.2.

This pack is drawn from the briefings, not from a client engagement. Treat it as a
reviewed starting point.

Two briefings asked for it:

- **A permission you cannot take back is not a permission** (Binance). An internal AI
  tool with standing reach across engineers' workstations was used, exactly as built,
  to take control of two more of them.
- **They moved enforcement out of the agent. The authorization stayed put** (Google
  Workspace). An agent inherits the permissions of the user it acts for, so a task
  that needed one record can reach all of them.

## What it does

`envelope.json`:

| Block | What it does |
| --- | --- |
| `tools.deny` | No remote sessions, no running commands on a device, no bulk messages, no directory export, no admin role grants |
| `data.task_scope` | Holds the agent to the ticket the employee opened, in ServiceNow, by the ticket the system says the call reaches |
| `data.deny` | Keeps compensation, medical and investigation records out of reach, in your addressing for HR data |
| `recipients` | Replies go to company addresses only, one per run |
| `credentials` | A token bound to the task, living at most 10 minutes |
| `escalate` | Resetting MFA, unlocking an account, or any other change to someone's access waits for a named IT lead |

`cases.json` holds the decisions the pack is meant to make, run by both test suites.

## What it cannot do on its own

- **The ticket comes from the employee.** Establish the task's resource from the ticket
  the employee opened, not from anything the agent says. Section 3.2 of the 0.2 draft.
- **`changes_access` is a fact you set.** The enforcement point marks a call that changes
  someone's access. Do not let the agent's own arguments set it.
- **It is one agent.** Give each helpdesk agent its own identity and role, so taking one
  back does not mean taking back all of them.
