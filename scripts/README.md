# Repository Scripts

- `scripts/checks/` — modular, single-pass quality gates:
  - `stage-runner.mjs`: cross-platform process execution, phased fail-fast scheduler, and Node test discovery.
  - `run.mjs`: declarative target registry (`fast`, `web`, `rust`, `python`, `skills`) with `--changed` support.
  - `frontend-naming-rules.mjs`: pure Knovum directory and file naming conventions.
  - `frontend-content-rules.mjs`: SFC line budget, script-setup/scoped-style, and security/boundary content scans.
  - `frontend-audit.mjs`: single-pass `src/` walker, `--changed` git filter, and CLI reporter.
  - `docs-integrity.mjs`: Knovum docs gate reusing `.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs`.
  - `__tests__/`: `node:test` self-tests for repository checks.
- `scripts/contracts.mjs` — Rust-to-TypeScript/Python contract generation (`pnpm contracts:generate`) and drift check (`pnpm check:contracts`).
- `scripts/desktop/` — desktop packaging helpers and Tauri configuration tests.

## npm script naming conventions

- The segment before `:` is the family's shared axis (what tab completion groups on); the suffix varies within the family.
- `check:*` is reserved for read-only validation gates; the umbrella `pnpm check` chains every required gate.
- Mutating operations use `<domain>:<verb>` (`contracts:generate`, `desktop:dev`, `e2e:build`).
- Bare verbs are single-tool escape hatches mapping onto one `run.mjs` stage: `lint`, `format`, `typecheck`, `test`.

Release and packaging operations live in [docs/release.md](../docs/release.md).
