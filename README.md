<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>Think spatially. Prove every claim. Own everything.</strong></p>

  <p>
    One native, local-first desktop app uniting an <strong>infinite research canvas</strong>,
    <strong>revision-locked AI citations</strong>, a <strong>full offline audio/video/image AI studio</strong>,
    <strong>multi-platform publishing</strong>, and a <strong>loopback MCP server</strong> for your local agents.
    <br />
    MIT licensed · No account required · Built with Rust, Tauri 2, and Vue 3.
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="#install"><strong>Install in 10s</strong></a> ·
    <a href="#why-people-switch-to-knovum">Why Knovum</a> ·
    <a href="#from-raw-chaos-to-published-proof">What It Does</a> ·
    <a href="#built-like-a-native-instrument">Architecture</a> ·
    <a href="#local-first--privacy-contract">Privacy</a> ·
    <a href="#build-from-source">Build</a> ·
    <a href="https://knovum.app">Website</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop app showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an AI answer with clickable source citations." />

<p align="center">
  <sub>
    Recognized by <strong>Konva</strong> (Showcase) · <strong>Reka UI</strong> (Showcase) ·
    <strong>KaTeX</strong> (Users) · <strong>sherpa-onnx</strong> (Reference) ·
    <strong>ACP</strong> (Clients) · <strong>JSON Canvas</strong> · <strong>audio.cpp</strong>
  </sub>
</p>

```bash
# macOS (Homebrew) — or grab macOS / Windows installers from GitHub Releases
brew tap madebyzan/knovum && brew install --cask knovum
```

## Why People Switch to Knovum

Right now, serious thinking is split across five disconnected tools: cloud AI notebooks that lock your research behind an account and silently serve stale claims when files change; Markdown vaults trapped in linear text; cloud whiteboards that can't read a PDF or run a model; and paid cloud media tools that meter every minute of transcription, vocal separation, or image editing.

**Knovum replaces that entire fragmented stack with one native desktop app that runs on your own machine.**

| What You Need         | **Knovum (Local-first)**                                         | Cloud AI Notebooks                  | Markdown Vaults                    | Cloud Whiteboards             |
| --------------------- | ---------------------------------------------------------------- | ----------------------------------- | ---------------------------------- | ----------------------------- |
| Ownership & Offline   | Local SQLite, LanceDB, and disk assets; works completely offline | Account-gated cloud storage         | Local files; offline-capable       | Cloud-only SaaS boards        |
| Spatial Thinking      | Infinite Konva canvas + Mind Map + built-in side-by-side browser | Linear chat and source sidebar      | Linear files or basic graph view   | Spatial board; locked formats |
| Verifiable AI Answers | Revision-locked PDF/audio jumps + stale-claim detection on disk  | Cloud-grounded; no local disk guard | Manual links only                  | None                          |
| Offline Media AI      | Local Whisper, diarization, stem split, dubbing, TTS, OCR, edit  | Cloud transcription only            | External plugins required          | None                          |
| Local Agent Protocol  | Builtin Agent + ACP desktop agents + loopback MCP OAuth 2.1      | Closed web interface                | Community scripts and file plugins | Proprietary REST APIs         |

## From Raw Chaos to Published Proof

### Research Without Tab Hell

- **Infinite Canvas, Mind Map & Knowledge Graph** — Lay out PDFs, notes, webpages, audio, video, images, code, and Space Portals on one Konva canvas; flip any document into a bidirectional Mind Map (with SVG export) or link `Claim`, `Evidence`, `Question`, `Decision`, `Concept`, and `Experiment` objects with typed relations and automated health checks.
- **Built-In Right-Sidebar Native Browser** — Read live web pages right next to your canvas with per-Space tab isolation, Desktop/Mobile UA switching, per-origin zoom, responsive device presets, in-page search, print, and download tracking.
- **Instant Capture & Open Portability** — Capture text, links, or push-to-talk **Voice to Inbox** dictation globally into your Inbox with triage suggestions; exchange canvases via open **JSON Canvas** (`.canvas`) or move a full Space package with assets and citations.

### AI That Shows Its Receipts

- **Click Any Claim, Land on the Proof** — Synthesized answers link directly to the exact highlighted PDF page, audio/video timestamp, or note heading they relied on.
- **Revision Guard Against Stale Numbers** — Generated notes and media store **Derivation Receipts** (exact inputs, source revisions, and model metadata). Edit an underlying file on disk and Knovum flags affected claims before you cite outdated data.
- **100% Offline Hybrid Search** — Query one Space or your entire library by exact phrase (`SQLite FTS5`) and meaning (`LanceDB` + local-only `Qwen3-Embedding-0.6B`) with zero workspace bytes leaving your machine.

### A Full Offline Media AI Studio — Zero Cloud Bills

- **Audio & Voice Pipeline** — Local `Whisper` / `Qwen3-ASR` transcription, multi-speaker diarization (`Pyannote 3.0` + `ERes2Net` / `CAM++`), word-level alignment (`Qwen3 Forced Aligner`), and `HTDemucs` vocal/accompaniment stem separation.
- **Audiobooks & Multi-Track Video Dubbing** — Produce multi-chapter audiobooks (WAV/MP3/M4B with pronunciation lexicon and cover art), voice cloning/design, multi-audio-track video dubbing with preserved background stems, and burned-in subtitle exports (SRT/WebVTT).
- **Non-Destructive Image Studio & OCR** — Crop, color-grade, remove backgrounds (`BiRefNet`, `BEN2`, `IS-Net Anime`), cut out objects (`MobileSAM`, `SAM 2.1`), erase/inpaint (`Big LaMa`), upscale (`Real-ESRGAN`), estimate depth (`Depth Anything V2`), and run local `PP-OCRv6` OCR.

### Turn Verified Research Into Published Work

- **Multi-Platform Publishing Studio** — Pick verified nodes from your Space, generate platform-adapted drafts with live desktop/mobile previews, or export cleanly to DOCX, PDF, PPTX, HTML, and Markdown.
- **Chrome Companion Extension ([`browser-extension/`](browser-extension/README.md))** — Manifest V3 companion over the loopback Local Bridge (`/api/v1`) for clipping webpages, highlights, and images straight into Knovum, prefilling publishing forms, and syncing creator studio metrics.

### Give Your Local Agents a Real Brain (`127.0.0.1`)

- **Builtin Agent & ACP Desktop Agents** — Run Knovum's bundled Python agent for read-only Space research and validated atomic edits, or hand tasks to desktop agents already installed on your machine via the **Agent Client Protocol (ACP)**.
- **Loopback-Only MCP Server with Native OAuth 2.1** — Disabled by default under **Settings → Local Access**, listening strictly on `127.0.0.1:47821/mcp`. Clients authenticate with PKCE S256 and a native approval dialog where you scope exact Spaces and permissions (`Read-only`, `Read & Capture`, or `Read & Write`) and revoke anytime; `credential` nodes always stay hidden.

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
<summary><strong>Static bearer token config (for MCP clients without OAuth)</strong></summary>

Create a scoped client under **Settings → Local Access** to generate a one-time token:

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

## Built Like a Native Instrument

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing the Vue 3 renderer, Tauri 2 Rust core, isolated local inference worker, and bundled Python agent runtime." />
  </picture>
</p>

- **Renderer (`src/`)** — Vue 3, TypeScript, Konva, and TipTap over auto-generated typed IPC contracts (`ts-rs` + JSON Schema).
- **Rust Core (`src-tauri/`)** — Tauri 2 shell and modular Rust workspace crates owning SQLite (`sqlx` + FTS5), LanceDB, provenance/derivation state, validated backups, and the loopback MCP/Bridge gateway.
- **Out-of-Process Inference Worker (`knovum-inference-worker`)** — Isolated Rust worker running `Candle`, `whisper.cpp`, `audio.cpp`, `sherpa-onnx`, and `ONNX Runtime`, with Metal acceleration on Apple Silicon.
- **Bundled Python Agent Runtime (`python/`)** — Isolated Python 3.11 runtime (`LangGraph` / `deepagents`) working alongside external ACP desktop agents.

See [`AGENTS.md`](AGENTS.md) for crate boundaries, invariants, and repository layout.

## Local-First & Privacy Contract

| Surface                           | Behavior                                                                                               | Network Activity                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| **Core Workspace & On-Device AI** | Spaces, SQLite, LanceDB embeddings, dictation, diarization, stem split, TTS, OCR, image/video editing  | **Offline** (no account required)                           |
| **Opt-In Cloud & Providers**      | Your configured AI providers, Ollama/local endpoints, ACP agents, or optional Knovum account features  | Sends only the explicit request context you choose to invoke |

- **Isolated credentials** — Provider keys and gateway tokens live in separate `secrets.db` and `local_gateway.db` files (`0600` on Unix, `journal_mode=DELETE` so secrets never linger in WAL sidecars, excluded from backups and blocked from general renderer reads).
- **SHA-256 verified weights** — Local models download on first use, verify against pinned SHA-256 digests with persisted receipts, and can be removed anytime in Settings.
- **Minimal opt-out telemetry** — Knovum sends one anonymous daily `app_started` ping (`installId`, `appVersion`, `platform`, `locale` — zero workspace content, prompts, or filenames) that can be turned off in Settings. Full details in [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

<details>
<summary><strong>On-device model catalog &amp; <code>HF_ENDPOINT</code> mirror setup</strong></summary>

| Capability                       | Model                                                         | Runtime                  |
| -------------------------------- | ------------------------------------------------------------- | ------------------------ |
| Semantic-search embeddings       | Qwen3-Embedding-0.6B                                          | Candle                   |
| Speech transcription             | Whisper (`tiny`–`large-v3`) / Qwen3-ASR + Silero VAD          | whisper.cpp / audio.cpp  |
| Speaker diarization              | Pyannote 3.0 + ERes2Net / CAM++                               | sherpa-onnx              |
| Vocal / accompaniment separation | HTDemucs                                                      | audio.cpp                |
| Word-level transcript alignment  | Qwen3 Forced Aligner                                          | audio.cpp                |
| Speech synthesis & voice cloning | VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 / MOSS-TTS-Nano | audio.cpp / ONNX Runtime |
| Background removal               | BiRefNet, BEN2, IS-Net Anime                                  | ONNX Runtime             |
| Image upscaling & inpainting     | Real-ESRGAN, Big LaMa                                         | ONNX Runtime             |
| Smart selection & depth          | MobileSAM, SAM 2.1 Hiera-Tiny, Depth Anything V2              | ONNX Runtime             |
| Optical character recognition    | PP-OCRv6 small                                                | ONNX Runtime             |

If access to `huggingface.co` is restricted on your network, set `HF_ENDPOINT` to a mirror (such as `https://hf-mirror.com`) and restart Knovum:

```bash
# macOS (~/.zshrc)
export HF_ENDPOINT="https://hf-mirror.com"

# Windows (Command Prompt)
setx HF_ENDPOINT "https://hf-mirror.com"
```

</details>

## Install

Download from **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)** or install via Homebrew (`brew tap madebyzan/knovum && brew install --cask knovum`).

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

## Build from Source

Requires **Node.js 22.13+** (Corepack), the Rust toolchain in `rust-toolchain.toml`, and **uv** on **macOS** or **Windows (x64)**. Build scripts automatically fetch the SHA-256-pinned prebuilt `knovum-inference-runtime` and FFmpeg binaries; native CMake/LLVM/Protobuf toolchains are only needed if building local inference suppliers from source (see [CONTRIBUTING.md](CONTRIBUTING.md)).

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
