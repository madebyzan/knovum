# First Build & Contributor Setup

Knovum uses a two-tier local development setup so most contributors can launch the desktop app quickly without compiling C++ inference suppliers from scratch.

## Prerequisites

- **Node.js 22.13+** with **Corepack** enabled (`corepack enable`)
- **Rust toolchain** pinned in `rust-toolchain.toml`
- **uv** (for the bundled Python `knovum-agent` sidecar)
- **Supported host OS:** macOS 14+ (Apple Silicon or Intel) or Windows 10 2004+ (x64). Linux desktop & inference runtime adaptation is in progress.

## Fast development path (recommended)

On supported macOS and Windows targets, `src-tauri/crates/inference-runtime/build_support/prebuilt.rs` automatically downloads and verifies the SHA-256-pinned precompiled `knovum-inference-runtime` archive during the first build.

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

## Full native inference build (optional)

Only needed if you are modifying native C++/Rust inference suppliers directly (rather than using the precompiled runtime archive). Install:

- **CMake**
- **Protobuf (`protoc`)**
- **LLVM / `libclang`**

### Windows `MAX_PATH` note

Nested CMake supplier builds run under `%LOCALAPPDATA%\knovum-build\<fingerprint>` to stay within the 260-character MSVC path budget. `cargo clean` does not remove that directory; delete it manually to reclaim disk space or force a clean supplier rebuild. See [scripts/README.md](../../scripts/README.md) for additional Windows build notes.

## Essential verification commands

| Command | Purpose |
| :--- | :--- |
| `node scripts/checks/run.mjs fast --changed` | Fast targeted checks during iteration |
| `pnpm check` | Full quality gate (web, Rust, Python, docs) |
| `pnpm check:web` | Typecheck, oxlint, dependency-cruiser, Vitest, knip, jscpd, oxfmt |
| `pnpm check:rust` | `cargo fmt`, `clippy -D warnings`, and workspace tests |
| `pnpm check:python` | `ruff`, strict `mypy`, and `pytest` for `python/` |
| `pnpm check:docs` | Markdown link, source path, and retired-term integrity check |
| `pnpm contracts:generate` | Regenerate Rust → TypeScript/Python wire contracts |
| `pnpm e2e` | WebdriverIO end-to-end suite against a debug build |
| `pnpm package` | Build desktop installers for the current platform |

> Run Cargo commands **serially** — never overlap parallel Cargo builds on the same workspace target directory.

## Companion subsystems

- **Chrome companion extension:** Lives in `browser-extension/` (Manifest V3) and communicates with Knovum over the local HTTP bridge.
- **UI localization:** See [src/locales/README.md](../../src/locales/README.md) for namespace ownership and glossary rules.
- **AI-assisted development:** Read [AGENTS.md](../../AGENTS.md) for hard architectural boundaries and verification rules.
