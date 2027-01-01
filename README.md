<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>Think spatially. Prove every claim.</strong></p>

  <p>
    A native, local-first desktop AI knowledge workbench built with Rust, Tauri 2, and Vue 3.
    <br />
    Spatial canvas, revision-locked citations, on-device media AI, and loopback MCP/ACP agents — no account required.
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=release&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>Website</strong></a> ·
    <a href="#install"><strong>Install</strong></a> ·
    <a href="#why-knovum">Why Knovum</a> ·
    <a href="#whats-inside">What's Inside</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#local-first--privacy-contract">Privacy</a> ·
    <a href="#build-from-source">Build</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop workbench showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an AI answer with clickable source citations." />

<p align="center">
  <sub>
    Recognized by <strong>Konva</strong> (Showcase) · <strong>Reka UI</strong> (Showcase) ·
    <strong>KaTeX</strong> (Users) · <strong>sherpa-onnx</strong> (Reference) ·
    <strong>ACP</strong> (Clients) · <strong>JSON Canvas</strong> · <strong>audio.cpp</strong>
  </sub>
</p>

## Install

On macOS, install with Homebrew:

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

Or download the latest installer from **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)**.

| Platform | Requirement                           | Installer                        |
| -------- | ------------------------------------- | -------------------------------- |
| macOS    | macOS 14 or later, Apple Silicon      | `Knovum_<version>_aarch64.dmg`   |
| macOS    | macOS 14 or later, Intel              | `Knovum_<version>_x64.dmg`       |
| Windows  | Windows 10 version 2004 or later, x64 | `Knovum_<version>_x64-setup.exe` |

> Full desktop Linux adaptation is in progress; Windows on ARM is not supported yet. In-app updates are verified against the release signature.

<details>
<summary><strong>First-launch security prompt on macOS / Windows</strong></summary>

Releases are not yet Apple-notarized or Authenticode-signed, so Gatekeeper and SmartScreen ask you to confirm the first launch. On macOS, open **System Settings → Privacy & Security**, find **"Knovum" was blocked to protect your Mac**, and choose **Open Anyway**.

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS Privacy and Security settings showing the Open Anyway confirmation for Knovum." />

</details>

## Why Knovum

Knowledge tools force a bad trade-off. Cloud AI notebooks synthesize fast, but lock your library behind an account and silently serve stale claims when source files change. Markdown vaults keep files local, but box thinking into linear text with no spatial canvas or native media studio. Cloud whiteboards give you space, but trap your work inside proprietary SaaS boards.

Knovum puts **spatial thinking**, **revision-locked citations**, **on-device media intelligence**, and **open local-agent protocols** into one native desktop workbench you control.

| Dimension             | **Knovum (Local-first)**                                      | Cloud AI Notebooks                  | Markdown Vaults                    | Cloud Whiteboards             |
| --------------------- | ------------------------------------------------------------- | ----------------------------------- | ---------------------------------- | ----------------------------- |
| Storage & Offline     | Local SQLite, LanceDB, and managed assets; works offline      | Account-gated cloud storage         | Local files; offline-capable       | Cloud-only SaaS boards        |
| Spatial Canvas        | Infinite Konva canvas + Mind Map + open `.canvas` exchange    | Linear chat and source sidebar      | Linear files or basic graph view   | Spatial board; locked formats |
| Citation Verification | Revision-locked PDF/audio jumps + stale-provenance detection  | Cloud-grounded; no local disk guard | Manual links only                  | None                          |
| On-Device Media AI    | Local ASR, diarization, stem split, TTS/dubbing, OCR, imaging | Cloud transcription only            | External plugins required          | None                          |
| Agent Protocols       | Builtin Agent + ACP desktop agents + loopback MCP OAuth 2.1   | Closed web interface                | Community scripts and file plugins | Proprietary REST APIs         |

## What's Inside

### Spatial Canvas, Mind Map & Structured Knowledge

- **Infinite Canvas & Scenes** — Arrange notes, Markdown, PDFs, Office docs, webpages, audio, video, images, code, and Space Portals on a Konva canvas with auto-layout Sections, Groups, Focus Mode, and saved Scenes.
- **Bidirectional Mind Map & Rich Editor** — Switch seamlessly between a TipTap block editor (`[[WikiLinks]]`, LaTeX math, tables, callouts, inline citations) and an interactive Mind Map with SVG export.
- **Typed Knowledge Graph & Checks** — Model `Claim`, `Evidence`, `Question`, `Decision`, `Concept`, and `Experiment` objects with typed relations (`supports`, `contradicts`, `depends-on`, `supersedes`, `derives-from`, and more), version history, Inbox Triage, and automated checks for unsupported claims or stale provenance.
- **Open Portability** — Exchange canvases via open **JSON Canvas** (`.canvas`), or export and import a complete Space package with assets, relations, and citations.

### Side-by-Side Research, Verifiable Citations & Offline Search

- **Standalone Right-Sidebar Native Browser** — Browse live web pages beside your canvas with per-Space tab isolation, Desktop/Mobile user-agent switching, per-origin zoom, responsive device presets, in-page search, print, and download tracking.
- **Revision-Locked Citations & Derivation Receipts** — Every AI answer links back to the exact PDF page highlight, audio/video timestamp, or note heading. Generated documents and media record their exact inputs and source revisions so Knovum flags affected claims when a source changes on disk.
- **Offline Hybrid Search** — Search one Space or your entire library locally by exact phrase (SQLite FTS5) and semantic similarity (LanceDB + local-only `Qwen3-Embedding-0.6B`), with zero workspace content leaving your machine.

### On-Device Media, Speech & Publishing Studio

- **Voice to Inbox & Audio Intelligence** — Trigger global push-to-talk local Whisper dictation that saves directly to your Inbox; run multi-speaker diarization (`Pyannote 3.0` + `ERes2Net` / `CAM++`), word-level alignment (`Qwen3 Forced Aligner`), and `HTDemucs` vocal/accompaniment stem separation offline.
- **Speech & Video Production** — Build multi-chapter audiobooks (WAV/MP3/M4B with pronunciation lexicon and cover art), multi-audio-track video dubbing with preserved background stems, and subtitled video derivations (SRT/WebVTT).
- **Non-Destructive Image Editor & OCR** — Crop, color-adjust, remove backgrounds (`BiRefNet`, `BEN2`, `IS-Net Anime`), cut out objects (`MobileSAM`, `SAM 2.1`), erase/inpaint (`Big LaMa`), upscale (`Real-ESRGAN`), estimate depth (`Depth Anything V2`), and run local OCR (`PP-OCRv6`).
- **Multi-Platform Publishing Studio & Chrome Companion** — Draft platform-adapted posts from selected Space sources with live desktop/mobile previews, export to DOCX/PDF/PPTX/HTML/Markdown, or use the Manifest V3 browser companion ([`browser-extension/`](browser-extension/README.md)) for web clipping, prefill dispatch, and creator analytics sync.

### Local Agents, ACP & Loopback MCP

- **Builtin Agent & ACP Desktop Agents** — Use Knovum's bundled Python agent for read-only Space research and validated atomic edits, or delegate to desktop agents installed on your machine over the **Agent Client Protocol (ACP)**.
- **Loopback-Only Local Gateway** — Disabled by default under **Settings → Local Access**, binding strictly to `127.0.0.1:47821`. Serves Streamable HTTP **MCP** (`/mcp`) with native **OAuth 2.1 (PKCE S256)** approval and **Local Bridge** (`/api/v1`) for the browser companion. Grant explicit per-Space access (`Read-only`, `Read & Capture`, or `Read & Write`) and revoke anytime; `credential` nodes always stay hidden.

```json
{
  "mcpServers": {
    "knovum": {
      "url": "http://127.0.0.1:47821/mcp"
    }
  }
}
```

<details>
<summary><strong>Static bearer token configuration (for MCP clients without OAuth)</strong></summary>

Add a client under **Settings → Local Access** to generate a one-time scoped token:

```json
{
  "mcpServers": {
    "knovum": {
      "url": "http://127.0.0.1:47821/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_KNOVUM_TOKEN"
      }
    }
  }
}
```

</details>

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing the Vue 3 renderer, Tauri 2 Rust core, isolated local inference worker, and bundled Python agent runtime." />
  </picture>
</p>

- **Renderer (`src/`)** — Vue 3, TypeScript, Konva, and TipTap driving the spatial canvas, Mind Map, editors, right-sidebar native webview browser, and media workbenches over generated typed IPC contracts (`ts-rs` + JSON Schema).
- **Rust Core (`src-tauri/`)** — Tauri 2 shell and modular Rust workspace crates owning SQLite (`sqlx` + FTS5), LanceDB vector indexing, derivation/provenance state, backup archives, OS integration, and the loopback MCP/Bridge gateway.
- **Isolated Local Inference Worker (`knovum-inference-worker`)** — Out-of-process Rust worker running embeddings (`Candle`), speech/audio (`whisper.cpp`, `audio.cpp`, `sherpa-onnx`), and vision/TTS (`ONNX Runtime`), with Metal acceleration on Apple Silicon.
- **Bundled Python Agent Runtime (`python/`)** — Isolated Python 3.11 runtime (`LangGraph` / `deepagents`) powering the Builtin Agent alongside external ACP desktop agents.

See [`AGENTS.md`](AGENTS.md) for crate boundaries, architectural invariants, and repository layout.

## Local-First & Privacy Contract

| Surface                      | Behavior                                                                                               | Network Activity                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| **Core Workspace & On-Device AI** | Spaces, SQLite, LanceDB embeddings, dictation, diarization, stem split, TTS, OCR, image/video editing | **Offline** (no account required)                           |
| **Opt-In Cloud & Providers** | Your configured AI providers, Ollama/local endpoints, ACP agents, or optional Knovum account features  | Sends only the explicit request context you choose to invoke |

- **Isolated credential storage** — API keys, provider secrets, and gateway tokens live in separate `secrets.db` and `local_gateway.db` files (`0600` on Unix, `journal_mode=DELETE` so secrets never linger in WAL sidecars, excluded from backups and blocked from general renderer reads).
- **SHA-256 verified local models** — Models download on first use, verify against pinned SHA-256 digests with persisted receipts, and can be removed anytime in Settings.
- **Transparent minimal telemetry** — Knovum sends a single anonymous daily `app_started` ping (`installId`, `appVersion`, `platform`, `locale` — zero workspace content, prompts, or filenames) that can be turned off in Settings. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

<details>
<summary><strong>On-device model catalog &amp; <code>HF_ENDPOINT</code> mirror setup</strong></summary>

| Capability                       | Model                                                         | Runtime                 |
| -------------------------------- | ------------------------------------------------------------- | ----------------------- |
| Semantic-search embeddings       | Qwen3-Embedding-0.6B                                          | Candle                  |
| Speech transcription             | Whisper (`tiny`–`large-v3`) / Qwen3-ASR + Silero VAD          | whisper.cpp / audio.cpp |
| Speaker diarization              | Pyannote 3.0 + ERes2Net / CAM++                               | sherpa-onnx             |
| Vocal / accompaniment separation | HTDemucs                                                      | audio.cpp               |
| Word-level transcript alignment  | Qwen3 Forced Aligner                                          | audio.cpp               |
| Speech synthesis & voice cloning | VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 / MOSS-TTS-Nano | audio.cpp / ONNX Runtime |
| Background removal               | BiRefNet, BEN2, IS-Net Anime                                  | ONNX Runtime            |
| Image upscaling & inpainting     | Real-ESRGAN, Big LaMa                                         | ONNX Runtime            |
| Smart selection & depth          | MobileSAM, SAM 2.1 Hiera-Tiny, Depth Anything V2              | ONNX Runtime            |
| Optical character recognition    | PP-OCRv6 small                                                | ONNX Runtime            |

If access to `huggingface.co` is restricted on your network, set `HF_ENDPOINT` to a mirror (such as `https://hf-mirror.com`) and restart Knovum:

```bash
# macOS (~/.zshrc)
export HF_ENDPOINT="https://hf-mirror.com"

# Windows (Command Prompt)
setx HF_ENDPOINT "https://hf-mirror.com"
```

</details>

## Build from Source

Requires **Node.js 22.13+** (with Corepack), the Rust toolchain pinned in `rust-toolchain.toml`, and **uv** on **macOS** or **Windows (x64)**. Build scripts automatically fetch the SHA-256-pinned prebuilt `knovum-inference-runtime` and FFmpeg binaries; native CMake/LLVM/Protobuf toolchains are only needed when building local inference suppliers from source (see [CONTRIBUTING.md](CONTRIBUTING.md)).

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| Command                        | Purpose                                                               |
| ------------------------------ | --------------------------------------------------------------------- |
| `pnpm desktop:dev`             | Launch the desktop app with the bundled Agent runtime                 |
| `pnpm check`                   | Full quality gate across web, Rust, Python, contracts, and docs       |
| `pnpm check:web`               | Typecheck, oxlint, dependency-cruiser, Vitest, knip, jscpd, and oxfmt |
| `pnpm check:rust`              | `cargo fmt`, `clippy -D warnings`, and Rust workspace tests           |
| `pnpm check:python`            | `ruff`, strict `mypy`, and `pytest` for the Agent runtime             |
| `pnpm check:docs`              | Validate repository documentation paths and integrity                 |
| `pnpm build:browser-extension` | Build the Manifest V3 Chrome companion extension                      |
| `pnpm package`                 | Build release desktop bundles for the current platform                |

**Governance & Docs:** [Contributing](CONTRIBUTING.md) · [Architecture (`AGENTS.md`)](AGENTS.md) · [Support](SUPPORT.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

## License & Star History

Released under the [MIT License](LICENSE). Third-party components retain their own licenses.

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
