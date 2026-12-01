// GENERATED FILE. Do not edit by hand.
//
// Regenerate with:  node packages/typescript/tools/gen-schema.mjs
//
// Copies of schema/intent-envelope-0.1.json and schema/intent-envelope-0.2.json,
// inlined so the package has no runtime dependency and no file reads. A copy can drift
// from what it copies, so the test suite compares them and fails if they stop
// matching: a validator enforcing a different schema than the one it points callers at
// is worse than no validator.

export const SCHEMA = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://securedai.org/schemas/intent-envelope/0.1.json",
  "title": "Intent Envelope",
  "description": "A declaration of what an AI agent is for, written before the agent runs and enforced outside the model at every tool call.",
  "type": "object",
  "required": [
    "intent_envelope",
    "id",
    "purpose",
    "principal",
    "tools",
    "limits",
    "on_no_response"
  ],
  "additionalProperties": false,
  "properties": {
    "intent_envelope": {
      "description": "Version of this specification the envelope is written against.",
      "const": "0.1"
    },
    "id": {
      "description": "Stable identifier for this envelope, unique within the deploying organization.",
      "type": "string",
      "pattern": "^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$"
    },
    "revision": {
      "description": "Incremented whenever the envelope changes. Enforcement points may refuse an unknown revision.",
      "type": "integer",
      "minimum": 1
    },
    "purpose": {
      "description": "What this agent is for, in terms a reviewer who owns the workflow can approve or reject.",
      "type": "string",
      "minLength": 10,
      "maxLength": 500
    },
    "principal": {
      "description": "Who the agent acts as, and on whose behalf.",
      "type": "object",
      "required": [
        "agent_identity"
      ],
      "additionalProperties": false,
      "properties": {
        "agent_identity": {
          "description": "The agent's own identity. Never a shared or human credential.",
          "type": "string",
          "minLength": 1
        },
        "on_behalf_of": {
          "description": "The human or team whose authority the agent is borrowing.",
          "type": "string"
        }
      }
    },
    "tools": {
      "description": "Which tools the agent may call. A call to anything not allowed is refused.",
      "type": "object",
      "required": [
        "allow"
      ],
      "additionalProperties": false,
      "properties": {
        "allow": {
          "type": "array",
          "minItems": 1,
          "items": {
            "$ref": "#/$defs/toolGrant"
          }
        },
        "deny": {
          "description": "Tools refused even if a future change widens the allow list. Deny always wins.",
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    },
    "data": {
      "description": "Which data the agent may reach, expressed in whatever addressing the deployment uses.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "allow": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "deny": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    },
    "recipients": {
      "description": "Who the agent may send anything to. Absent means nobody.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "allow": {
          "description": "Addresses or domain patterns the agent may contact.",
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "max_per_run": {
          "type": "integer",
          "minimum": 0
        }
      }
    },
    "limits": {
      "description": "Budget the run may consume before it is stopped.",
      "type": "object",
      "minProperties": 1,
      "additionalProperties": false,
      "properties": {
        "max_tool_calls": {
          "type": "integer",
          "minimum": 1
        },
        "max_records": {
          "type": "integer",
          "minimum": 0
        },
        "max_spend_usd": {
          "type": "number",
          "minimum": 0
        },
        "max_runtime_seconds": {
          "type": "integer",
          "minimum": 1
        }
      }
    },
    "escalate": {
      "description": "Actions that are inside the envelope but must pause for a named human.",
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "when",
          "to"
        ],
        "additionalProperties": false,
        "properties": {
          "when": {
            "description": "The condition that triggers escalation, in the deployment's own expression syntax.",
            "type": "string",
            "minLength": 1
          },
          "to": {
            "description": "A named human or rota. Never an unattended address.",
            "type": "string",
            "minLength": 1
          },
          "timeout_seconds": {
            "type": "integer",
            "minimum": 1
          }
        }
      }
    },
    "expires": {
      "description": "After this instant the envelope is invalid and every call is refused.",
      "type": "string",
      "format": "date-time"
    },
    "on_no_response": {
      "description": "What happens when an escalation is never answered. Only deny is safe.",
      "enum": [
        "deny",
        "allow"
      ]
    }
  },
  "$defs": {
    "toolGrant": {
      "type": "object",
      "required": [
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "constraints": {
          "description": "Argument constraints the enforcement point checks before the call is made.",
          "type": "object"
        }
      }
    }
  }
} as const;

export const SCHEMA_02 = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://securedai.org/schemas/intent-envelope/0.2.json",
  "title": "Intent Envelope",
  "description": "A declaration of what an AI agent is for, written before the agent runs and enforced outside the model at every tool call.",
  "type": "object",
  "required": [
    "intent_envelope",
    "id",
    "purpose",
    "principal",
    "tools",
    "limits",
    "on_no_response"
  ],
  "additionalProperties": false,
  "properties": {
    "intent_envelope": {
      "description": "Version of this specification the envelope is written against.",
      "const": "0.2"
    },
    "id": {
      "description": "Stable identifier for this envelope, unique within the deploying organization.",
      "type": "string",
      "pattern": "^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$"
    },
    "revision": {
      "description": "Incremented whenever the envelope changes. Enforcement points may refuse an unknown revision.",
      "type": "integer",
      "minimum": 1
    },
    "purpose": {
      "description": "What this agent is for, in terms a reviewer who owns the workflow can approve or reject.",
      "type": "string",
      "minLength": 10,
      "maxLength": 500
    },
    "principal": {
      "description": "Who the agent acts as, and on whose behalf.",
      "type": "object",
      "required": [
        "agent_identity"
      ],
      "additionalProperties": false,
      "properties": {
        "agent_identity": {
          "description": "The agent's own identity. Never a shared or human credential.",
          "type": "string",
          "minLength": 1
        },
        "on_behalf_of": {
          "description": "The human or team whose authority the agent is borrowing.",
          "type": "string"
        }
      }
    },
    "tools": {
      "description": "Which tools the agent may call. A call to anything not allowed is refused.",
      "type": "object",
      "required": [
        "allow"
      ],
      "additionalProperties": false,
      "properties": {
        "allow": {
          "type": "array",
          "minItems": 1,
          "items": {
            "$ref": "#/$defs/toolGrant"
          }
        },
        "deny": {
          "description": "Tools refused even if a future change widens the allow list. Deny always wins.",
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    },
    "data": {
      "description": "Which data the agent may reach, expressed in whatever addressing the deployment uses.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "allow": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "deny": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "processors": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "description": "Inference providers and subprocessors a prompt or record may reach. Absent leaves processors unconstrained; present and empty means none."
        },
        "task_scope": {
          "description": "Systems, such as google.drive or salesforce, where a call may reach only the resources the task named, or what they contain. The task's resources and each call's resource are facts the enforcement point establishes, never the agent's arguments.",
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      }
    },
    "recipients": {
      "description": "Who the agent may send anything to. Absent means nobody.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "allow": {
          "description": "Addresses or domain patterns the agent may contact.",
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "max_per_run": {
          "type": "integer",
          "minimum": 0
        }
      }
    },
    "limits": {
      "description": "Budget the run may consume before it is stopped.",
      "type": "object",
      "minProperties": 1,
      "additionalProperties": false,
      "properties": {
        "max_tool_calls": {
          "type": "integer",
          "minimum": 1
        },
        "max_records": {
          "type": "integer",
          "minimum": 0
        },
        "max_spend_usd": {
          "type": "number",
          "minimum": 0
        },
        "max_runtime_seconds": {
          "type": "integer",
          "minimum": 1
        }
      }
    },
    "escalate": {
      "description": "Actions that are inside the envelope but must pause for a named human.",
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "when",
          "to"
        ],
        "additionalProperties": false,
        "properties": {
          "when": {
            "description": "The condition that triggers escalation, in the deployment's own expression syntax.",
            "type": "string",
            "minLength": 1
          },
          "to": {
            "description": "A named human or rota. Never an unattended address.",
            "type": "string",
            "minLength": 1
          },
          "timeout_seconds": {
            "type": "integer",
            "minimum": 1
          }
        }
      }
    },
    "expires": {
      "description": "After this instant the envelope is invalid and every call is refused.",
      "type": "string",
      "format": "date-time"
    },
    "on_no_response": {
      "description": "What happens when an escalation is never answered. Only deny is safe.",
      "enum": [
        "deny",
        "allow"
      ]
    },
    "egress": {
      "description": "Which hosts the agent's tools may reach over the network. Deny always wins. Absent leaves egress unconstrained by this rule; a deployment should set it.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "allow": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "description": "Hosts: an exact name or IP, a leading dot or *. for any subdomain, or an IPv4 CIDR range."
        },
        "deny": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "description": "Hosts refused even if allowed, in the same forms. Metadata and internal ranges belong here."
        }
      }
    },
    "credentials": {
      "description": "How long a credential an agent uses may live, and what it must be bound to.",
      "type": "object",
      "required": [
        "bind"
      ],
      "additionalProperties": false,
      "properties": {
        "bind": {
          "description": "run: the credential names this run. task: it names this run and this task.",
          "enum": [
            "run",
            "task"
          ]
        },
        "max_lifetime_seconds": {
          "description": "The longest a credential may be valid for, from issue to expiry.",
          "type": "integer",
          "minimum": 1
        }
      }
    },
    "amendment": {
      "description": "Who may change this envelope, and which tools change it. The governed agent never may.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "approvers": {
          "description": "Named people whose Ed25519 signature a new revision needs.",
          "type": "array",
          "minItems": 1,
          "items": {
            "type": "object",
            "required": [
              "id",
              "public_key"
            ],
            "additionalProperties": false,
            "properties": {
              "id": {
                "description": "A named person, never a shared mailbox.",
                "type": "string",
                "minLength": 1
              },
              "public_key": {
                "description": "Ed25519 public key, SPKI PEM.",
                "type": "string",
                "minLength": 40
              }
            }
          }
        },
        "protected_tools": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "description": "Tools that change envelopes, policies or controls. Denied to the governed agent whatever tools.allow says."
        }
      }
    },
    "components": {
      "description": "Admission of MCP servers, skills and plugins into this agent's toolset.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "require_manifest": {
          "description": "Refuse any component that does not declare its tools and egress in a manifest.",
          "type": "boolean"
        }
      }
    }
  },
  "$defs": {
    "toolGrant": {
      "type": "object",
      "required": [
        "name"
      ],
      "additionalProperties": false,
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1
        },
        "constraints": {
          "description": "Argument constraints the enforcement point checks before the call is made.",
          "type": "object"
        },
        "system": {
          "description": "The system this tool reaches. When it is on data.task_scope, a call with no established resource is refused.",
          "type": "string",
          "minLength": 1
        },
        "facts": {
          "description": "Bounds on what the enforcement point established about the call from systems of record, not on its arguments. Each entry is a range for a numeric fact ({\"max\", \"min\"}) or the exact value the fact must have. A bounded fact that was not established is refused.",
          "type": "object",
          "additionalProperties": {
            "$ref": "#/$defs/factBound"
          }
        }
      }
    },
    "factBound": {
      "description": "A range for a numeric fact, or the exact value a fact must have.",
      "type": [
        "object",
        "string",
        "number",
        "boolean"
      ],
      "additionalProperties": false,
      "minProperties": 1,
      "properties": {
        "max": {
          "type": "number"
        },
        "min": {
          "type": "number"
        }
      }
    }
  }
} as const;

/** Every version this package validates and evaluates. */
export const SCHEMAS = { '0.1': SCHEMA, '0.2': SCHEMA_02 } as const;
