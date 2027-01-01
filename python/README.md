# Knovum Builtin Agent Runtime (`python/`)

Bundled Python sidecar (`knovum-agent`) powering Knovum's Builtin Agent workflows (planning, read-only Space research, and validated atomic change sets).

## Architecture & security isolation

- **Zero secret access:** Runs as an isolated subprocess launched by the Rust core. It never reads `secrets.db` or `local_gateway.db`; all privileged model calls and Space mutations pass through the Rust orchestrator and approval policy.
- **Generated wire contracts:** Schemas under `python/contracts/` and `python/schemas/` are generated from Rust via `pnpm contracts:generate`. Never hand-edit generated contract files.
- **Mechanical invariants:** Package layering and line budgets are enforced by `python/tests/test_architecture.py`.

## Development & verification

Dependencies are pinned with `uv` (`python/pyproject.toml` and `python/uv.lock`):

```bash
pnpm check:python
```

Run targeted `pytest` files directly:

```bash
uv run --project python --locked pytest python/tests/test_architecture.py
```

Desktop development (`pnpm desktop:dev`) automatically prepares and validates the Python worker environment before launching Vite and Tauri. See `scripts/README.md` for packaging and PyInstaller distribution details.
