from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from operator import add
from typing import Annotated, Any, cast

from langchain.agents.middleware import (
    AgentMiddleware,
    AgentState,
    ExtendedModelResponse,
    ModelRequest,
    ModelResponse,
    ToolCallRequest,
)
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langchain_core.tools import BaseTool
from langgraph.config import get_config
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime
from langgraph.types import Command, interrupt

from knovum_agent_runtime.contracts.generated.control import AgentExecutionIdentity, AgentPauseInterrupt
from knovum_agent_runtime.contracts.generated.tools import AgentToolAdmission
from knovum_agent_runtime.contracts.values import RESEARCH_EXCLUDED_TOOLS
from knovum_agent_runtime.projection import ProjectionPublisher
from knovum_agent_runtime.transport import Peer


@dataclass
class ExecutionContext:
    identity: AgentExecutionIdentity
    peer: Peer
    graph: CompiledStateGraph[Any, Any, Any, Any]
    projection: ProjectionPublisher
    is_paused: bool = False
    is_cancelled: bool = False
    admitted_requests: dict[str, str] = field(default_factory=dict)
    completed_requests: dict[str, list[str]] = field(default_factory=dict)
    research_slots: asyncio.Semaphore = field(default_factory=lambda: asyncio.Semaphore(2))

    def check_control_point(self) -> None:
        if self.is_cancelled:
            raise asyncio.CancelledError("agent-runtime-cancelled")
        if self.is_paused:
            interrupt(
                AgentPauseInterrupt(type="pause", run_id=self.identity.run_id).model_dump(mode="json", by_alias=True)
            )

    async def checkpoint_id(self) -> str | None:
        return await self.projection.latest_checkpoint_id()


class CheckpointState(AgentState):
    model_receipts: Annotated[list[str], add]


def checkpoint_root_namespace(raw_namespace: str) -> str:
    return raw_namespace.rpartition("|")[0]


def find_tool_call_message(messages: Sequence[BaseMessage], tool_call_id: str | None) -> AIMessage:
    if not tool_call_id:
        raise RuntimeError("agent-runtime-tool-intent-not-durable")
    for message in reversed(messages):
        if isinstance(message, AIMessage) and any(call.get("id") == tool_call_id for call in message.tool_calls):
            return message
    raise RuntimeError("agent-runtime-tool-intent-not-durable")


class ControlMiddleware(AgentMiddleware[CheckpointState, ExecutionContext]):
    state_schema = CheckpointState

    def __init__(self, *, read_only: bool = False) -> None:
        self.read_only = read_only

    async def awrap_model_call(
        self,
        request: ModelRequest[ExecutionContext],
        handler: Callable[[ModelRequest[ExecutionContext]], Awaitable[ModelResponse[Any]]],
    ) -> ExtendedModelResponse[Any]:
        if self.read_only:
            tools = [
                tool
                for tool in request.tools
                if (tool.name if isinstance(tool, BaseTool) else tool["name"]) not in RESEARCH_EXCLUDED_TOOLS
            ]
            request = request.override(tools=tools)
        response = await handler(request)
        # Persist the result and its admission receipts in the same model-node checkpoint.
        return ExtendedModelResponse(response, Command(update=self.drain_model_receipts(request.runtime.context)))

    async def abefore_model(self, state: CheckpointState, runtime: Runtime[ExecutionContext]) -> dict[str, Any]:
        runtime.context.check_control_point()
        return self.drain_model_receipts(runtime.context)

    @staticmethod
    def drain_model_receipts(context: ExecutionContext) -> dict[str, Any]:
        namespace = checkpoint_root_namespace(get_config()["configurable"].get("checkpoint_ns", ""))
        return {"model_receipts": context.completed_requests.pop(namespace, [])}

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[ToolMessage | Command[Any]]],
    ) -> ToolMessage | Command[Any]:
        context = cast(ExecutionContext, request.runtime.context)
        context.check_control_point()
        tool_call_id = request.tool_call.get("id")
        message = find_tool_call_message(request.state["messages"], tool_call_id)
        if message.id is None or tool_call_id is None:
            raise RuntimeError("agent-runtime-tool-intent-not-durable")
        await context.peer.request(
            "agentRuntime.admitTool",
            AgentToolAdmission(
                sibling_tools=[call["name"] for call in message.tool_calls],
                identity=context.identity,
                graph_namespace=request.runtime.config["configurable"].get("checkpoint_ns", ""),
                message_id=message.id,
                tool_call_id=tool_call_id,
                name=request.tool_call["name"],
            ),
        )
        if request.tool_call["name"] == "task":
            async with context.research_slots:
                context.check_control_point()
                return await handler(request)
        return await handler(request)
