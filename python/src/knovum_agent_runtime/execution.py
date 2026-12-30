from __future__ import annotations

import asyncio
import contextlib
import time
from typing import Any, cast

from langchain_core.messages import BaseMessage
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from knovum_agent_runtime.composition import close_model_clients, close_turn_model_clients, create_agent_graph
from knovum_agent_runtime.contracts.generated.control import (
    AgentExecute,
    AgentExecutionIdentity,
    AgentExecutionObservation,
    AgentExecutionState,
    AgentInterrupt,
)
from knovum_agent_runtime.contracts.generated.messages import AgentContentDelta, AgentProjection
from knovum_agent_runtime.control import ExecutionContext
from knovum_agent_runtime.inputs import execution_input
from knovum_agent_runtime.projection import ProjectionPublisher, export_projection, reasoning_text, visible_text
from knovum_agent_runtime.transport import HostRejectedError, Peer

DELTA_COALESCE_SECONDS = 0.016


async def close_execution_resources() -> None:
    await close_model_clients()


class _DeltaCoalescer:
    """Coalesces consecutive streamed text/reasoning chunks for the same message within a short frame window."""

    def __init__(self, peer: Peer, execution_identity: AgentExecutionIdentity) -> None:
        self._peer = peer
        self._execution_identity = execution_identity
        self._method: str | None = None
        self._message_id: str | None = None
        self._chunks: list[str] = []
        self._last_flush = time.monotonic()

    async def push(self, method: str, message_id: str, chunk: str) -> None:
        if self._method is not None and (self._method != method or self._message_id != message_id):
            await self.flush()
        self._method = method
        self._message_id = message_id
        self._chunks.append(chunk)
        if time.monotonic() - self._last_flush >= DELTA_COALESCE_SECONDS:
            await self.flush()

    async def flush(self) -> None:
        if self._method is None or self._message_id is None or not self._chunks:
            return
        method = self._method
        message_id = self._message_id
        text = "".join(self._chunks)
        self._method = None
        self._message_id = None
        self._chunks.clear()
        self._last_flush = time.monotonic()
        await self._peer.notify(
            method,
            AgentContentDelta(identity=self._execution_identity, message_id=message_id, text=text),
        )


class Execution:
    def __init__(self, request: AgentExecute, saver: AsyncSqliteSaver, peer: Peer) -> None:
        self.request = request
        self.peer = peer
        self.saver = saver
        self.graph = create_agent_graph(request, saver)
        self.publisher = ProjectionPublisher(
            self.graph, saver, peer, request.identity.thread_id, request.after_checkpoint_id
        )
        self.context = ExecutionContext(request.identity, peer, graph=self.graph, projection=self.publisher)
        self.task: asyncio.Task[Any] | None = None

    @property
    def is_running(self) -> bool:
        return self.task is not None

    @property
    def thread_id(self) -> str:
        return self.request.identity.thread_id

    def matches_identity(self, identity: AgentExecutionIdentity) -> bool:
        return self.request.identity == identity

    async def export_projection(self, after_checkpoint_id: str | None) -> AgentProjection:
        return await export_projection(self.graph, self.saver, self.thread_id, after_checkpoint_id)

    def pause(self) -> None:
        self.context.is_paused = True

    async def run(self) -> AgentExecutionObservation:
        if self.context.is_cancelled:
            with contextlib.suppress(Exception):
                await close_turn_model_clients()
            raise HostRejectedError(-32000, "agent-runtime-cancelled")
        task = asyncio.create_task(self._run_graph())
        self.task = task
        try:
            return await task
        except asyncio.CancelledError:
            if not task.done():
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            current = asyncio.current_task()
            outer_cancelled = current is not None and current.cancelling() > 0
            if self.context.is_cancelled and not outer_cancelled:
                raise HostRejectedError(-32000, "agent-runtime-cancelled") from None
            raise
        finally:
            self.task = None
            with contextlib.suppress(Exception):
                await close_turn_model_clients()

    async def _run_graph(self) -> AgentExecutionObservation:
        config: RunnableConfig = {
            "configurable": {"thread_id": self.request.identity.thread_id},
            "recursion_limit": 512,
        }
        previous = await self.graph.aget_state(config)
        if previous.config["configurable"].get("checkpoint_id"):
            await self.publisher.commit()
        await self.peer.request("agentRuntime.requireRecovery", self.request.identity)
        inputs = await execution_input(self.request, self.graph, latest_state=previous)
        deltas = _DeltaCoalescer(self.peer, self.request.identity)
        stream_failed = False
        try:
            async for event in self.graph.astream(
                inputs,
                config,
                context=self.context,
                stream_mode=["messages", "updates"],
                subgraphs=True,
                durability="sync",
            ):
                namespace, mode, payload = cast(tuple[tuple[str, ...], str, Any], event)
                if mode == "messages":
                    if namespace:
                        continue
                    message, metadata = cast(tuple[BaseMessage, dict[str, Any]], payload)
                    if "knovum:model:main" in metadata.get("tags", []) and message.id:
                        thinking = reasoning_text(message)
                        if thinking:
                            await deltas.push("agentRuntime.reasoningDelta", message.id, thinking)
                        text = visible_text(message)
                        if text:
                            await deltas.push("agentRuntime.contentDelta", message.id, text)
                elif mode == "updates":
                    if not namespace:
                        await deltas.flush()
                    await self.publisher.commit()
        except BaseException:
            stream_failed = True
            raise
        finally:
            if stream_failed:
                with contextlib.suppress(Exception, asyncio.CancelledError):
                    await deltas.flush()
            else:
                await deltas.flush()
        snapshot = await self.graph.aget_state(config)
        await self.publisher.commit()
        interrupts = [AgentInterrupt.model_validate(item.value) for task in snapshot.tasks for item in task.interrupts]
        return AgentExecutionObservation(
            identity=self.request.identity,
            checkpoint_id=snapshot.config["configurable"]["checkpoint_id"],
            state=AgentExecutionState.interrupted if interrupts else AgentExecutionState.completed,
            interrupts=interrupts,
        )

    def cancel(self) -> None:
        self.context.is_cancelled = True
        if self.task is not None:
            self.task.cancel()
