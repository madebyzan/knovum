from __future__ import annotations

import asyncio
import io
from contextlib import AsyncExitStack
from pathlib import Path
from typing import Any

import pytest
from agent_runtime.test_execution import request_value

import knovum_agent_runtime.execution as execution_module
from knovum_agent_runtime.contracts.generated.control import (
    AgentExecute,
    AgentExecutionIdentity,
    AgentExecutionObservation,
    AgentExecutionState,
    AgentInitialize,
)
from knovum_agent_runtime.contracts.values import GRAPH_VERSION, PROTOCOL_VERSION
from knovum_agent_runtime.server import Server
from knovum_agent_runtime.transport import HostRejectedError, Peer


def _init_request(tmp_path: Path) -> AgentInitialize:
    return AgentInitialize(
        protocol_version=PROTOCOL_VERSION,
        graph_version=GRAPH_VERSION,
        checkpoint_path=str(tmp_path / "checkpoint.sqlite"),
    )


def test_server_dispatch_handles_control_pause_cancel_and_rejects_concurrent_execute(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def run() -> None:
        started = asyncio.Event()
        paused = False
        cancelled = False

        class FakeExecution:
            def __init__(self, request: AgentExecute, _saver: Any, _peer: Any) -> None:
                self.request = request
                self.is_running = False
                self._gate: asyncio.Future[None] = asyncio.get_running_loop().create_future()

            @property
            def thread_id(self) -> str:
                return self.request.identity.thread_id

            def matches_identity(self, identity: AgentExecutionIdentity) -> bool:
                return self.request.identity == identity

            def pause(self) -> None:
                nonlocal paused
                paused = True

            def cancel(self) -> None:
                nonlocal cancelled
                cancelled = True
                if not self._gate.done():
                    self._gate.cancel()

            async def run(self) -> AgentExecutionObservation:
                self.is_running = True
                started.set()
                try:
                    await self._gate
                    return AgentExecutionObservation(
                        identity=self.request.identity,
                        checkpoint_id="cp-1",
                        state=AgentExecutionState.completed,
                        interrupts=[],
                    )
                finally:
                    self.is_running = False

        monkeypatch.setattr(execution_module, "Execution", FakeExecution)
        payload = request_value(tmp_path)
        async with AsyncExitStack() as lifetime:
            server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
            await server.initialize(_init_request(tmp_path))

            exec_task = asyncio.create_task(server.dispatch("agentRuntime.execute", payload))
            await started.wait()

            # Concurrent execute is rejected while an execution is active.
            with pytest.raises(HostRejectedError, match="agent-runtime-not-ready"):
                await server.dispatch("agentRuntime.execute", payload)

            # Control with mismatched identity is rejected.
            wrong_identity = {**payload["identity"], "controlEpoch": 99}
            with pytest.raises(HostRejectedError, match="agent-runtime-execution-identity-mismatch"):
                await server.dispatch(
                    "agentRuntime.control",
                    {"identity": wrong_identity, "operation": "pause"},
                )

            # Control pause forwards cleanly.
            await server.dispatch(
                "agentRuntime.control",
                {"identity": payload["identity"], "operation": "pause"},
            )
            assert paused is True

            # Control cancel cancels the active execution and clears server.execution.
            await server.dispatch(
                "agentRuntime.control",
                {"identity": payload["identity"], "operation": "cancel"},
            )
            assert cancelled is True
            with pytest.raises(asyncio.CancelledError):
                await exec_task
            assert server.execution is None

            # Stale control after cancellation fails cleanly instead of targeting a dead execution.
            with pytest.raises(HostRejectedError, match="agent-runtime-execution-identity-mismatch"):
                await server.dispatch(
                    "agentRuntime.control",
                    {"identity": payload["identity"], "operation": "pause"},
                )

    asyncio.run(run())


def test_server_dispatch_clears_execution_on_error(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        class FailingExecution:
            def __init__(self, request: AgentExecute, _saver: Any, _peer: Any) -> None:
                self.request = request
                self.is_running = False

            def matches_identity(self, identity: AgentExecutionIdentity) -> bool:
                return self.request.identity == identity

            async def run(self) -> AgentExecutionObservation:
                raise RuntimeError("execution-boom")

        monkeypatch.setattr(execution_module, "Execution", FailingExecution)
        payload = request_value(tmp_path)
        async with AsyncExitStack() as lifetime:
            server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
            await server.initialize(_init_request(tmp_path))

            with pytest.raises(RuntimeError, match="execution-boom"):
                await server.dispatch("agentRuntime.execute", payload)
            assert server.execution is None

            with pytest.raises(HostRejectedError, match="agent-runtime-execution-identity-mismatch"):
                await server.dispatch(
                    "agentRuntime.control",
                    {"identity": payload["identity"], "operation": "cancel"},
                )

    asyncio.run(run())
