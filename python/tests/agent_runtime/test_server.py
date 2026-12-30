from __future__ import annotations

import asyncio
import io
import json
import socket
import time
from contextlib import AsyncExitStack
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from agent_runtime.test_execution import request_value

import knovum_agent_runtime.execution as execution_module
from knovum_agent_runtime.contracts.generated.control import (
    AgentControl,
    AgentControlOperation,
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


def test_duplex_control_cancel_settles_execute_immediately_with_structured_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def run() -> None:
        started = asyncio.Event()
        child_cancelled = asyncio.Event()

        class BlockingGraph:
            async def aget_state(self, _config: Any) -> Any:
                return SimpleNamespace(config={"configurable": {}}, values={}, tasks=[])

            async def astream(self, *_args: Any, **_kwargs: Any) -> Any:
                started.set()
                try:
                    await asyncio.Future()
                except asyncio.CancelledError:
                    child_cancelled.set()
                    raise
                yield ()  # pragma: no cover

        monkeypatch.setattr(execution_module, "create_agent_graph", lambda *_a, **_kw: BlockingGraph())

        host_socket, worker_socket = socket.socketpair()
        with (
            host_socket,
            worker_socket,
            host_socket.makefile("rwb", buffering=0) as host_io,
            worker_socket.makefile("rwb", buffering=0) as worker_io,
        ):
            host = Peer(host_io, host_io)
            worker = Peer(worker_io, worker_io)

            async def host_handler(method: str, _params: Any) -> Any:
                if method == "agentRuntime.requireRecovery":
                    return None
                raise AssertionError(f"unexpected host call: {method}")

            async with AsyncExitStack() as lifetime:
                server = Server(worker, lifetime)
                host_task = asyncio.create_task(host.run(host_handler))
                worker_task = asyncio.create_task(worker.run(server.dispatch))
                try:
                    await asyncio.wait_for(host.request("agentRuntime.initialize", _init_request(tmp_path)), 2)
                    execute_request = AgentExecute.model_validate_json(json.dumps(request_value(tmp_path)))
                    exec_task = asyncio.create_task(host.request("agentRuntime.execute", execute_request))
                    await asyncio.wait_for(started.wait(), 2)

                    cancel_started = time.monotonic()
                    await host.notify(
                        "agentRuntime.control",
                        AgentControl(identity=execute_request.identity, operation=AgentControlOperation.cancel),
                    )
                    with pytest.raises(HostRejectedError, match="agent-runtime-cancelled") as exc_info:
                        await asyncio.wait_for(exec_task, 2)
                    elapsed = time.monotonic() - cancel_started

                    assert exc_info.value.code == -32000
                    assert elapsed < 0.5
                    assert child_cancelled.is_set()
                    assert server.execution is None
                finally:
                    host.close()
                    worker.close()
                    host_socket.shutdown(socket.SHUT_RDWR)
                    await asyncio.gather(host_task, worker_task, return_exceptions=True)

    asyncio.run(run())


def test_peer_teardown_cancels_child_execution_task_and_reraises_cancelled_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def run() -> None:
        started = asyncio.Event()
        child_cancelled = asyncio.Event()

        class BlockingGraph:
            async def aget_state(self, _config: Any) -> Any:
                return SimpleNamespace(config={"configurable": {}}, values={}, tasks=[])

            async def astream(self, *_args: Any, **_kwargs: Any) -> Any:
                started.set()
                try:
                    await asyncio.Future()
                except asyncio.CancelledError:
                    child_cancelled.set()
                    raise
                yield ()  # pragma: no cover

        monkeypatch.setattr(execution_module, "create_agent_graph", lambda *_a, **_kw: BlockingGraph())

        class StubPeer:
            async def request(self, _method: str, _params: Any) -> Any:
                return None

            async def notify(self, _method: str, _params: Any) -> None:
                return None

        async with AsyncExitStack() as lifetime:
            server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
            await server.initialize(_init_request(tmp_path))
            assert server.saver is not None
            execute_request = AgentExecute.model_validate_json(json.dumps(request_value(tmp_path)))
            execution = execution_module.Execution(execute_request, server.saver, StubPeer())  # type: ignore[arg-type]

            outer_task = asyncio.create_task(execution.run())
            await asyncio.wait_for(started.wait(), 2)
            outer_task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await outer_task
            assert child_cancelled.is_set()
            assert not execution.is_running

    asyncio.run(run())


def test_server_tracks_and_cancels_warm_import_task_on_teardown(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import knovum_agent_runtime.server as server_module

    async def run() -> None:
        warm_started = asyncio.Event()
        warm_cancelled = asyncio.Event()

        async def blocking_to_thread(*_args: Any, **_kwargs: Any) -> Any:
            warm_started.set()
            try:
                await asyncio.Future()
            except asyncio.CancelledError:
                warm_cancelled.set()
                raise

        monkeypatch.setattr(server_module.asyncio, "to_thread", blocking_to_thread)

        async with AsyncExitStack() as lifetime:
            server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
            await server.initialize(_init_request(tmp_path))
            await asyncio.wait_for(warm_started.wait(), 2)
            assert server._warm_task is not None
            tracked_task = server._warm_task

        assert warm_cancelled.is_set()
        assert tracked_task.cancelled()
        assert server._warm_task is None

    asyncio.run(run())
