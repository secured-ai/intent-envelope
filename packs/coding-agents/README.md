# Coding agents

A starting envelope for a coding agent working in one repository on one task: Claude
Code, Cursor, Copilot's agent mode, or one you built. Intent Envelope 0.2.

This pack is drawn from the briefings, not from a client engagement. Treat it as a
reviewed starting point, and change it to fit how your teams actually work.

Three briefings asked for it:

- **Don't ask again is a standing authorization** (Apiiro). 2,539 secrets were found
  in coding agent approval files across 1,994 public repositories. Choosing not to be
  asked again saved the command, and any credential typed into it, into a file the
  repository tracked.
- **One vendor key reached as many as 5,000 machines** (Cursor). Coding agent traces,
  kept for training, held credentials nobody had redacted.
- **They took down the release. The access that made it stayed** (agent-framework on
  PyPI). The payload asked the instance metadata service and the token endpoints for
  fresh credentials, from a build host that could mint them on demand.

## What is in it

`envelope.json`:

| Block | What it does |
| --- | --- |
| `tools.deny` | Refuses `approve_command_permanently` and `edit_agent_settings`, so a standing approval is never written, plus reading environment secrets and publishing a package |
| `data.deny` | Keeps the agent out of `.env`, `.npmrc`, `.pypirc`, `.aws`, `.ssh` and the agents' own local settings files, in your addressing for repository paths |
| `egress` | The package registries and GitHub, and the metadata and internal ranges from the egress baseline pack refused even if the allow list is widened |
| `credentials` | A token bound to the task and living at most 15 minutes |
| `amendment.protected_tools` | Editing the envelope or a CI workflow is changing the controls, which the agent may never do |
| `escalate` | A push waits for a named engineer, and is refused if nobody answers in 30 minutes |

`cases.json` holds the decisions the pack is meant to make, and both implementations'
test suites run them.

## What it cannot do on its own

- **The tool names are yours to map.** An agent's own tools are called what its vendor
  calls them. Map them to these names in the enforcement point, or rename the grants.
- **It does not redact traces.** If you keep agent traces, they are a secrets store.
  Classify them as one, and see the trace redactor on the roadmap.
- **A path the agent reports is a claim.** Section 2.1 of the specification: establish
  which file a tool actually opens, after symlinks, rather than reading the argument.
