# Repository Scripts

- `scripts/checks/` — unified quality gates:
  - `run.mjs`: phased fail-fast runner (`node scripts/checks/run.mjs <fast|web|rust|skills> [--changed]`).
  - `frontend-audit.mjs`: single-pass frontend structure and Vue SFC size (≤ 280 non-blank lines) auditor.
  - `docs-integrity.mjs`: Knovum wrapper invoking `.agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs`.
  - `tests/`: `node:test` self-tests for repository checks.
- `scripts/contracts.mjs` — Rust-to-TypeScript/Python contract generation and drift check (`pnpm contracts:check`).
- `scripts/desktop/` — desktop packaging helpers and Tauri configuration tests.

Root `scripts/check*.mjs` files are thin backward-compatible shims forwarding to `scripts/checks/`. Release and packaging operations live in [docs/release.md](../docs/release.md).
