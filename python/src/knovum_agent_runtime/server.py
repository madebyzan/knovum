from __future__ import annotations

import asyncio
import contextlib
import importlib
import json
from contextlib import AsyncExitStack
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypeVar

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from pydantic import BaseModel, ValidationError

from knovum_agent_runtime.contracts.generated.control import (
    AgentControl,
    AgentControlOperation,
    AgentExecute,
    AgentExecutionState,
    AgentInitialize,
    AgentPruneThreads,
    AgentReady,
)
from knovum_agent_runtime.contracts.generated.messages import AgentProjectionRequest
from knovum_agent_runtime.contracts.values import GRAPH_VERSION, PROTOCOL_VERSION, RPC_METHODS
from knovum_agent_runtime.retention import prune_checkpoints
from knovum_agent_runtime.transport import HostRejectedError, Peer

SQLITE_BUSY_TIMEOUT_MS = 5000

if TYPE_CHECKING:
    from knovum_agent_runtime.execution import Execution

Model = TypeVar("Model", bound=BaseModel)


def parse_parameters(model: type[Model], value: Any) -> Model:
    # The wire value arrives as plain Python objects, but the generated contract is validated in
    # JSON mode: StrEnum members and other JSON coercions are only defined there, so the value is
    # serialized once to enter that mode. transport.reject_nonfinite has already bounded it.
    try:
        return model.model_validate_json(json.dumps(value, allow_nan=False))
    except (ValidationError, ValueError):
        raise HostRejectedError(-32602, "agent-runtime-invalid-parameters") from None


class Server:
    def __init__(self, peer: Peer, lifetime: AsyncExitStack) -> None:
        self.peer = peer
        self.lifetime = lifetime
        self.saver: AsyncSqliteSaver | None = None
        self.execution: Execution | None = None
        self._execution_cleanup_registered = False
        self._warm_handle: asyncio.Handle | None = None
        self._warm_task: asyncio.Task[Any] | None = None

    async def dispatch(self, method: str, value: Any) -> Any:
        match method:
            case "agentRuntime.initialize":
                return await self.initialize(parse_parameters(AgentInitialize, value))
            case "agentRuntime.execute":
                if self.saver is None or (self.execution is not None and self.execution.is_running):
                    raise HostRejectedError(-32000, "agent-runtime-not-ready")
                request = parse_parameters(AgentExecute, value)
                from knovum_agent_runtime.execution import Execution, close_execution_resources

                if not self._execution_cleanup_registered:
                    self.lifetime.push_async_callback(close_execution_resources)
                    self._execution_cleanup_registered = True

                execution = Execution(request, self.saver, self.peer)
                self.execution = execution
                try:
                    observation = await execution.run()
                except BaseException:
                    if self.execution is execution:
                        self.execution = None
                    raise
                if observation.state == AgentExecutionState.completed and self.execution is execution:
                    self.execution = None
                return observation
            case "agentRuntime.control":
                control = parse_parameters(AgentControl, value)
                if self.execution is None or not self.execution.matches_identity(control.identity):
                    raise HostRejectedError(-32000, "agent-runtime-execution-identity-mismatch")
                if control.operation == AgentControlOperation.cancel:
                    self.execution.cancel()
                else:
                    self.execution.pause()
                return None
            case "agentRuntime.projection":
                projection = parse_parameters(AgentProjectionRequest, value)
                if self.execution is None or projection.thread_id != self.execution.thread_id:
                    raise HostRejectedError(-32000, "agent-runtime-thread-unbound")
                return await self.execution.export_projection(projection.after_checkpoint_id)
            case "agentRuntime.pruneThreads":
                prune = parse_parameters(AgentPruneThreads, value)
                if self.saver is None or (self.execution is not None and self.execution.is_running):
                    raise HostRejectedError(-32000, "agent-runtime-not-idle")
                await prune_checkpoints(self.saver, prune)
                return None
            case "agentRuntime.shutdown":
                if self.execution is not None:
                    self.execution.cancel()
                self.peer.request_shutdown()
                return None
        raise HostRejectedError(-32601, "agent-runtime-method-not-found")

    async def initialize(self, request: AgentInitialize) -> AgentReady:
        if self.saver is not None:
            raise HostRejectedError(-32000, "agent-runtime-already-initialized")
        if request.protocol_version != PROTOCOL_VERSION or request.graph_version != GRAPH_VERSION:
            raise HostRejectedError(-32000, "agent-runtime-version-unsupported")
        path = Path(request.checkpoint_path)
        if not path.is_absolute():
            raise HostRejectedError(-32602, "agent-runtime-checkpoint-path-invalid")
        path.parent.mkdir(parents=True, exist_ok=True)
        self.saver = await self.lifetime.enter_async_context(AsyncSqliteSaver.from_conn_string(str(path)))
        await self.saver.setup()
        async with self.saver.lock:
            await self.saver.conn.execute("PRAGMA synchronous=NORMAL")
            await self.saver.conn.execute(f"PRAGMA busy_timeout={SQLITE_BUSY_TIMEOUT_MS}")
            await self.saver.conn.execute("PRAGMA cache_size=-16384")
            await self.saver.conn.execute("PRAGMA temp_store=MEMORY")
        self.lifetime.push_async_callback(self._cancel_warm_imports)
        # Pre-import the execution graph stack in the background so a warmed idle process is
        # immediately ready for Turn 1 without blocking the initialize handshake.
        self._warm_handle = asyncio.get_running_loop().call_soon(self._schedule_warm_imports)
        return AgentReady(protocol_version=PROTOCOL_VERSION, graph_version=GRAPH_VERSION)

    def _schedule_warm_imports(self) -> None:
        self._warm_handle = None
        task = asyncio.create_task(asyncio.to_thread(importlib.import_module, "knovum_agent_runtime.execution"))
        self._warm_task = task
        task.add_done_callback(self._finish_warm_imports)

    def _finish_warm_imports(self, completed: asyncio.Task[Any]) -> None:
        if self._warm_task is completed:
            self._warm_task = None
        if not completed.cancelled():
            completed.exception()

    async def _cancel_warm_imports(self) -> None:
        if self._warm_handle is not None:
            self._warm_handle.cancel()
            self._warm_handle = None
        task = self._warm_task
        if task is not None:
            self._warm_task = None
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task


async def serve() -> None:
    async with AsyncExitStack() as lifetime:
        peer = Peer(diagnostic_methods=RPC_METHODS)
        server = Server(peer, lifetime)
        await peer.run(server.dispatch)


def main() -> None:
    asyncio.run(serve())
