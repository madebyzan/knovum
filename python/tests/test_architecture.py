from __future__ import annotations

import ast
import graphlib
import importlib.util
import subprocess
import sys
import tomllib
from pathlib import Path

import pytest
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

SOURCE = Path(__file__).resolve().parents[1] / "src"
SUBPROCESS_CHECK_TIMEOUT_SECONDS = 20
DEPENDENCIES: dict[str, dict[str, set[str]]] = {
    "knovum_agent_runtime": {
        "__init__": set(),
        "__main__": {"server"},
        "contracts": set(),
        "transport": {"contracts"},
        "server": {"contracts", "execution", "retention", "transport"},
        "retention": {"contracts"},
        "execution": {"composition", "contracts", "control", "inputs", "projection", "transport"},
        "composition": {"contracts", "control", "host_tools", "model_binding", "skills", "transport"},
        "skills": {"contracts"},
        "control": {"contracts", "projection", "transport"},
        "inputs": {"contracts", "host_tools"},
        "host_tools": {"contracts", "control"},
        "budget": {"contracts", "control"},
        "model_binding": {"budget", "contracts"},
        "checkpoints": set(),
        "projection": {"checkpoints", "contracts", "transport"},
    }
}
TOOLING_PACKAGES = {"scripts", "tests", "acceptance", "runtime", "generate_python_contracts"}
FRAMEWORK_PACKAGES = {"langchain", "langchain_core", "langgraph", "deepagents"}


def imports(source: str, package: str) -> set[str]:
    dependencies: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            dependencies.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            if node.level:
                module = importlib.util.resolve_name("." * node.level + module, package)
            dependencies.add(module)
            dependencies.update(f"{module}.{alias.name}" for alias in node.names if alias.name != "*")
    return dependencies


def check_dependencies(source: str, module: str, owner: str) -> None:
    package = module.rsplit(".", 1)[0]
    root = module.split(".")[0]
    allowed = DEPENDENCIES[root][owner] | {owner}
    for dependency in imports(source, package):
        parts = dependency.split(".")
        assert parts[0] not in TOOLING_PACKAGES, f"{module}: tooling dependency {dependency}"
        if not parts[0].startswith("knovum_"):
            continue
        assert parts[0] == root, f"{module}: undeclared cross-capability dependency {dependency}"
        if len(parts) > 1:
            assert parts[1] in DEPENDENCIES[root], f"{module}: unknown dependency {dependency}"
            assert parts[1] in allowed, f"{module}: forbidden dependency {dependency}"


def test_all_source_packages_have_explicit_dependency_and_test_ownership() -> None:
    packages = {path.name for path in SOURCE.iterdir() if path.is_dir() and path.name != "__pycache__"}
    assert packages == DEPENDENCIES.keys()
    for package in packages:
        assert (SOURCE.parent / "tests" / package.removeprefix("knovum_")).is_dir()
        modules = list((SOURCE / package).rglob("*.py"))
        owners = {path.relative_to(SOURCE / package).parts[0].removesuffix(".py") for path in modules}
        assert owners == DEPENDENCIES[package].keys()
        for path in modules:
            module = ".".join(path.relative_to(SOURCE).with_suffix("").parts)
            owner = path.relative_to(SOURCE / package).parts[0].removesuffix(".py")
            check_dependencies(path.read_text(), module, owner)


def test_declared_module_dependency_graph_is_acyclic() -> None:
    for package, graph in DEPENDENCIES.items():
        try:
            graphlib.TopologicalSorter(graph).prepare()
        except graphlib.CycleError as error:
            pytest.fail(f"{package}: cyclic module dependency involving {error.args[1]}")


def test_transport_and_contracts_never_import_agent_frameworks() -> None:
    root = SOURCE / "knovum_agent_runtime"
    guarded = [root / "transport.py", *(root / "contracts").rglob("*.py")]
    for path in guarded:
        module = ".".join(path.relative_to(SOURCE).with_suffix("").parts)
        package = module.rsplit(".", 1)[0]
        for dependency in imports(path.read_text(), package):
            top = dependency.split(".")[0]
            assert top not in FRAMEWORK_PACKAGES, f"{module}: framework leak {dependency}"

    checkpoint_helpers = [root / "checkpoints.py", root / "retention.py"]
    for path in checkpoint_helpers:
        module = ".".join(path.relative_to(SOURCE).with_suffix("").parts)
        package = module.rsplit(".", 1)[0]
        for dependency in imports(path.read_text(), package):
            top = dependency.split(".")[0]
            assert top not in {"langchain", "langchain_core", "deepagents"} and not top.startswith("langchain_"), (
                f"{module}: agent framework leak {dependency}"
            )
            if top == "langgraph":
                assert dependency == "langgraph" or dependency.startswith("langgraph.checkpoint"), (
                    f"{module}: non-checkpoint langgraph leak {dependency}"
                )


def test_agent_spec_covers_all_declared_provider_packages() -> None:
    from policy import bundled_packages

    pyproject_path = SOURCE.parent / "pyproject.toml"
    pyproject = tomllib.loads(pyproject_path.read_text())
    deps = pyproject["project"]["dependencies"]
    spec_source = (SOURCE.parent / "packaging" / "agent.spec").read_text()
    assert "bundled_packages(" in spec_source, "agent.spec must derive packages dynamically from pyproject.toml"
    derived = set(bundled_packages(pyproject_path))
    for raw in deps:
        dist = canonicalize_name(Requirement(raw).name)
        if dist.startswith("langchain-") and dist != "langchain-core":
            import_name = dist.replace("-", "_")
            assert import_name in derived, f"bundled_packages missing provider package {import_name}"


@pytest.mark.parametrize(
    "source",
    [
        "import knovum_other.runtime.worker",
        "from knovum_other import runtime",
        "from ..runtime import worker",
        "from .. import runtime",
        "from scripts.runtime import artifacts",
        "from acceptance import evaluator",
    ],
)
def test_capability_boundary_rejects_absolute_relative_and_package_imports(source: str) -> None:
    with pytest.raises((AssertionError, ImportError)):
        check_dependencies(source, "knovum_agent_runtime.skills", "skills")


@pytest.mark.parametrize(
    "source",
    ["from .contracts import wire_model", "from .skills import Skill", "from . import contracts"],
)
def test_capability_boundary_accepts_owned_dependencies(source: str) -> None:
    check_dependencies(source, "knovum_agent_runtime.skills", "skills")


def test_control_initialization_and_malformed_requests_do_not_load_model_providers(tmp_path: Path) -> None:
    script = """
import importlib.abc
import sys
class RejectProviders(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        providers = {'deepagents', 'langchain_openai', 'langchain_anthropic', 'langchain_google_genai',
            'langchain_ollama'}
        if fullname.startswith('langgraph.graph') or fullname.split('.')[0] in providers:
            raise AssertionError('Control initialization loaded a model provider: ' + fullname)
sys.meta_path.insert(0, RejectProviders())
import knovum_agent_runtime.server
import asyncio
import io
from contextlib import AsyncExitStack
from knovum_agent_runtime.server import Server, AgentInitialize, GRAPH_VERSION, PROTOCOL_VERSION
from knovum_agent_runtime.transport import Peer, HostRejectedError
async def run():
    async with AsyncExitStack() as lifetime:
        server = Server(Peer(io.BytesIO(), io.BytesIO()), lifetime)
        await server.initialize(AgentInitialize(protocol_version=PROTOCOL_VERSION,
            graph_version=GRAPH_VERSION, checkpoint_path=sys.argv[1]))
        try:
            await server.dispatch('agentRuntime.execute', {})
        except HostRejectedError as error:
            assert error.code == -32602
        else:
            raise AssertionError('Malformed execution request was accepted')
asyncio.run(run())
"""
    process = subprocess.run(
        [sys.executable, "-I", "-B", "-c", script, str(tmp_path / "checkpoint.sqlite")],
        capture_output=True,
        text=True,
        timeout=SUBPROCESS_CHECK_TIMEOUT_SECONDS,
    )
    assert process.returncode == 0, process.stderr


def test_python_source_files_stay_within_line_budget() -> None:
    generated_root = SOURCE / "knovum_agent_runtime" / "contracts" / "generated"
    violations: list[str] = []
    for path in sorted(SOURCE.rglob("*.py")):
        if path.is_relative_to(generated_root):
            continue
        non_blank = sum(1 for line in path.read_text().splitlines() if line.strip())
        if non_blank > 350:
            violations.append(f"{path.relative_to(SOURCE)} ({non_blank} non-blank lines)")
    assert violations == [], f"Python source files exceeding 350 non-blank lines: {violations}"


def test_init_files_contain_no_reexports() -> None:
    violations: list[str] = []
    for path in sorted(SOURCE.rglob("__init__.py")):
        tree = ast.parse(path.read_text())
        for node in tree.body:
            if (
                isinstance(node, ast.Expr)
                and isinstance(node.value, ast.Constant)
                and isinstance(node.value.value, str)
            ):
                continue
            violations.append(f"{path.relative_to(SOURCE)}:{node.lineno}")
    assert violations == [], f"__init__.py must not re-export symbols or run code: {violations}"


def test_no_sibling_file_and_directory_sharing_stem() -> None:
    violations: list[str] = []
    for directory in [SOURCE, *(p for p in SOURCE.rglob("*") if p.is_dir() and p.name != "__pycache__")]:
        dirs = {entry.name for entry in directory.iterdir() if entry.is_dir() and entry.name != "__pycache__"}
        for file in directory.iterdir():
            if file.is_file() and file.suffix == ".py" and file.stem in dirs:
                violations.append(str(file.relative_to(SOURCE)))
    assert violations == [], f"Sibling <name>.py and <name>/ directories are forbidden: {violations}"


def test_python_license_matches_repository_license() -> None:
    repo_root = SOURCE.parents[1]
    assert (SOURCE.parent / "LICENSE").read_bytes() == (repo_root / "LICENSE").read_bytes()
