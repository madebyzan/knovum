# Repository Scripts

- `scripts/checks/` — modular, single-pass quality gates:
  - `stage-runner.mjs`: cross-platform process execution, phased fail-fast scheduler, and Node test discovery.
  - `run.mjs`: declarative target registry (`all`, `fast`, `web`, `rust`, `python`, `skills`, `typecheck`, `e2e-build`, `e2e`) with `--changed` support.
  - `frontend-audit.mjs`: Knovum frontend policy (strict-modular preset, authorized core/ and types-file exceptions, repo-specific custom pattern rules) executed by the architecture-guardrails skill engine; this module adds the `--changed` git filter and CLI reporting. Rule atoms live in `.agents/skills/architecture-guardrails/scripts/`.
  - `docs-integrity.mjs`: Knovum docs gate reusing `.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs`.
  - `__tests__/`: `node:test` self-tests for repository checks, including a line-budget consistency guard pinning `.oxlintrc.json`, `src-tauri/src/architecture_tests.rs`, and `python/tests/test_architecture.py` to the shared defaults in `.agents/skills/architecture-guardrails/scripts/lib/line-budget.mjs`.
- `scripts/contracts.mjs` — Rust-to-TypeScript/Python contract generation (`pnpm contracts:generate`) and drift check (`pnpm check:contracts`).
- `scripts/desktop/` — desktop packaging helpers and Tauri configuration tests.

## npm script naming conventions

- The segment before `:` is the family's shared axis (what tab completion groups on); the suffix varies within the family.
- `check:*` is reserved for read-only validation gates; the umbrella `pnpm check` runs `run.mjs all`.
- Mutating operations use `<domain>:<verb>` (`contracts:generate`, `desktop:dev`, `e2e:build`).
- Bare verbs expose one stage or tool for fast iteration (`lint`, `format`, `typecheck`, `test`).
- Multi-stage pipelines are declared in `run.mjs` targets; package.json never chains raw tools with `&&`.
- Atomic gates are invoked directly so their full CLI stays reachable (`--changed`, `--format json`).
- Alias chains over sibling script names are the one allowed exception (`security` chains `security:web && security:python && security:rust`).

Release and packaging operations live in [docs/release.md](../docs/release.md).
