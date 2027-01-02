from __future__ import annotations

from typing import Any

from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command

from knovum_agent_runtime.contracts.generated.control import AgentExecute
from knovum_agent_runtime.contracts.generated.messages import AgentInputRole
from knovum_agent_runtime.host_tools import content_blocks


async def execution_input(
    request: AgentExecute,
    graph: CompiledStateGraph[Any, Any, Any, Any],
    latest_state: Any | None = None,
) -> Any:
    if request.resume is not None:
        if request.messages:
            raise ValueError("agent-runtime-resume-cannot-append-input")
        return Command(resume=request.resume)
    if not request.messages:
        return None
    if (
        not request.input_id.startswith("input:")
        or sum(message.id == request.input_id for message in request.messages) != 1
    ):
        raise ValueError("agent-runtime-input-identity-invalid")
    if latest_state is not None:
        latest_checkpoint_id = latest_state.config["configurable"].get("checkpoint_id")
        if latest_checkpoint_id is None:
            return _build_messages(request)
        if any(message.id == request.input_id for message in latest_state.values.get("messages", [])):
            return None
        if request.after_checkpoint_id is not None and latest_checkpoint_id == request.after_checkpoint_id:
            return _build_messages(request)
    config: RunnableConfig = {"configurable": {"thread_id": request.identity.thread_id}}
    async for state in graph.aget_state_history(config):
        if any(message.id == request.input_id for message in state.values.get("messages", [])):
            # The host may resend an input whose checkpoint ACK was lost. Continue
            # pending nodes; never append or re-execute an already completed turn.
            return None
        if (
            request.after_checkpoint_id is not None
            and state.config["configurable"].get("checkpoint_id") == request.after_checkpoint_id
        ):
            break
    return _build_messages(request)


def _build_messages(request: AgentExecute) -> dict[str, list[HumanMessage | AIMessage]]:
    return {
        "messages": [
            HumanMessage(id=message.id, content=content_blocks(message.content))
            if message.role is AgentInputRole.user
            else AIMessage(id=message.id, content=content_blocks(message.content))
            for message in request.messages
        ]
    }
