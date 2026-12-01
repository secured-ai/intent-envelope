"""Enforce an envelope inside an agent framework, at the point it runs a tool.

One module per framework, each importing that framework only when used, so installing
intent-envelope pulls in none of them:

    intent_envelope.adapters.langgraph         ToolNode(tools, **guard_tool_node(ep))
    intent_envelope.adapters.crewai            Agent(tools=guard_tools(ep, tools))
    intent_envelope.adapters.autogen           AssistantAgent(tools=guard_tools(ep, tools))
    intent_envelope.adapters.openai_agents     Agent(tools=guard_tools(ep, tools))
    intent_envelope.adapters.claude_agent_sdk  ClaudeAgentOptions(hooks=hooks(ep))

Each one decides the call with the EnforcementPoint you pass, before the tool runs, with
the arguments the tool will actually run with. A refused call never runs, and the agent
is told why in the framework's own way. The EnforcementPoint keeps the run's counts and
every decision, as it does without a framework.
"""

from ._core import Verdict, adecide, decide

__all__ = ["Verdict", "decide", "adecide"]
