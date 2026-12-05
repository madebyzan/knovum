# Repository Scripts

- `scripts/checks/` — modular, single-pass quality gates:
  - `stage-runner.mjs`: cross-platform process execution, phased fail-fast scheduler, and Node test discovery.
  - `run.mjs`: declarative target registry (`fast`, `web`, `rust`, `skills`) with `--changed` support.
  - `frontend-rules.mjs`: pure Knovum frontend naming, SFC budget, and security/boundary rules.
  - `frontend-audit.mjs`: single-pass `src/` walker, `--changed` git filter, and CLI reporter.
  - `docs-integrity.mjs`: Knovum docs gate reusing `.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs`.
  - `tests/`: `node:test` self-tests for repository checks.
- `scripts/contracts.mjs` — Rust-to-TypeScript/Python contract generation and drift check (`pnpm contracts:check`).
- `scripts/desktop/` — desktop packaging helpers and Tauri configuration tests.

Release and packaging operations live in [docs/release.md](../docs/release.md).
