<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>Think spatially. Prove every claim.</strong></p>

  <p>
    A local-first desktop AI workspace for visual thinking and verifiable research.
    <br />
    Arrange sources on an infinite canvas, jump from any AI claim to the exact PDF page or audio second, and catch stale citations when files change on disk — no account required.
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="#download"><strong>Download</strong></a> ·
    <a href="#why-knovum">Why Knovum</a> ·
    <a href="#how-it-works">How It Works</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#privacy--local-first-boundaries">Privacy</a> ·
    <a href="#faq">FAQ</a> ·
    <a href="#build-from-source">Build</a> ·
    <a href="https://knovum.app">Website</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop workspace showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an AI answer with clickable source citations." />

<p align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest"><strong>Download for macOS &amp; Windows</strong></a>
  &nbsp;·&nbsp;
  <a href="#download">Platform details</a>
</p>

```bash
# macOS (Homebrew)
brew tap madebyzan/knovum && brew install --cask knovum
```

## Why Knovum

Most knowledge work is split across tools that don't trust each other. Cloud AI notebooks summarize quickly, but lock your library behind an account and silently serve stale claims when source files change. Markdown vaults keep files local, but box thinking into linear text with no spatial canvas or native media tools. Cloud whiteboards give you room to think, but trap your notes inside proprietary SaaS boards.

Knovum brings **spatial thinking**, **revision-locked citations**, **on-device media tools**, and **open local-agent protocols** into one native desktop workspace that stays on your machine.

| What Matters          | **Knovum (Local-first)**                                      | Cloud AI Notebooks                  | Markdown Vaults                    | Cloud Whiteboards             |
| --------------------- | ------------------------------------------------------------- | ----------------------------------- | ---------------------------------- | ----------------------------- |
| Ownership & Offline   | Local database and files on your disk; works offline          | Account-gated cloud storage         | Local files; offline-capable       | Cloud-only SaaS boards        |
| Spatial Thinking      | Infinite canvas, Mind Map, and built-in side-by-side browser  | Linear chat and source sidebar      | Linear files or basic graph view   | Spatial board; locked formats |
| Verifiable Citations  | Jumps to exact PDF page or audio second; flags stale sources  | Cloud-grounded; no local disk guard | Manual links only                  | None                          |
| On-Device Media Tools | Built-in offline transcription, voice, audio, image, and OCR  | Cloud transcription only            | External plugins required          | None                          |
| Local Agent Access    | Builtin Agent, ACP desktop agents, and loopback MCP OAuth 2.1 | Closed web interface                | Community scripts and file plugins | Proprietary REST APIs         |

## How It Works

### Spatial Canvas, Mind Map & Built-In Browser

- **One canvas for all your material** — Arrange notes, Markdown, PDFs, Office documents, webpages, audio, video, images, code, and Space Portals in a single Space with Sections, Groups, Focus Mode, and saved Scenes.
- **Document & Mind Map, two ways** — Write in a rich block editor with bidirectional `[[WikiLinks]]`, LaTeX math, tables, and inline citations, or switch to an interactive Mind Map and export SVG.
- **Structured knowledge when you want it** — Link `Claim`, `Evidence`, `Question`, `Decision`, `Concept`, and `Experiment` objects with typed relations, version history, Inbox triage, and automated checks for unsupported claims or stale sources. Use as much or as little structure as your work needs.
- **Side-by-side native browser** — Read live web pages next to your canvas with per-Space tabs, desktop/mobile view modes, per-origin zoom, in-page search, print, and download tracking.

### Citations Tied to Source Revisions

- **Jump straight to the proof** — Every AI answer cites the passages it relied on, opening the exact highlighted PDF page, audio/video timestamp, or note heading.
- **Stale-source guard** — Generated documents and media keep derivation receipts recording their exact inputs and source revisions. When a source file changes on disk, Knovum flags affected claims before you reuse outdated numbers.
- **Offline hybrid search** — Search one Space or your entire library locally by exact phrase and semantic meaning, with zero workspace content leaving your machine.

### Offline Audio, Video & Image Studio

- **Voice to Inbox & audio workflows** — Trigger global push-to-talk local dictation that saves silently to your Inbox; transcribe recordings with speaker labels, align word-level timestamps, and separate vocals from background music offline.
- **Speech & video production** — Produce multi-chapter audiobooks (WAV/MP3/M4B with pronunciation lexicon and cover art), clone or design voices, dub videos across multiple audio tracks while keeping original background audio, and export subtitled videos (SRT/WebVTT).
- **Non-destructive image editing & OCR** — Crop, adjust color, remove backgrounds, cut out objects, erase and repair regions, upscale, estimate depth, and extract text from scans and screenshots locally.

### Publishing & Browser Companion

- **From verified research to finished output** — Pick sources from your Space to draft platform-adapted posts with live desktop and mobile previews, or export cleanly to DOCX, PDF, PPTX, HTML, and Markdown.
- **Chrome companion extension ([`browser-extension/`](browser-extension/README.md))** — Clip webpages, highlights, and images directly into Knovum, prefill publishing forms for final review, and sync creator analytics over the local bridge.

### Local Agents & Loopback MCP

- **Builtin Agent & desktop agents (ACP)** — Use Knovum's bundled Python agent for read-only Space research and validated atomic edits, or hand tasks to desktop agents already installed on your machine through the Agent Client Protocol (ACP).
- **Loopback-only MCP gateway** — Off by default under **Settings → Local Access**, listening strictly on `127.0.0.1:47821/mcp`. Compatible clients sign in via OAuth 2.1 with a native approval dialog where you choose exact Spaces and permissions (`Read-only`, `Read & Capture`, or `Read & Write`) and revoke anytime; `credential` nodes always stay hidden.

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

## Download

**[Download the latest release](https://github.com/madebyzan/knovum/releases/latest)**, or install on macOS via Homebrew:

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

| Platform | Requirement                           | Installer                        |
| -------- | ------------------------------------- | -------------------------------- |
| macOS    | macOS 14 or later, Apple Silicon      | `Knovum_<version>_aarch64.dmg`   |
| macOS    | macOS 14 or later, Intel              | `Knovum_<version>_x64.dmg`       |
| Windows  | Windows 10 version 2004 or later, x64 | `Knovum_<version>_x64-setup.exe` |

> Full desktop Linux adaptation is in progress; Windows on ARM is not supported yet. In-app updates are verified against the release signature.

**A simple way to start:** create a Space, drop in two or three PDFs, notes, or recordings you are already working with, and write down one question. Add an AI provider in Settings only when you want AI-generated answers.

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing the Vue 3 renderer, Tauri 2 Rust core, isolated local inference worker, and bundled Python agent runtime." />
  </picture>
</p>

- **Renderer (`src/`)** — Vue 3, TypeScript, Konva, and TipTap communicating over generated typed IPC contracts (`ts-rs` + JSON Schema).
- **Rust Core (`src-tauri/`)** — Tauri 2 shell and modular Rust workspace crates owning SQLite (`sqlx` + FTS5), LanceDB, provenance/derivation state, validated backups, and the loopback MCP/Local Bridge gateway.
- **Out-of-Process Inference Worker (`knovum-inference-worker`)** — Isolated Rust worker running `Candle`, `whisper.cpp`, `audio.cpp`, `sherpa-onnx`, and `ONNX Runtime`, with Metal acceleration on Apple Silicon.
- **Bundled Python Agent Runtime (`python/`)** — Isolated Python 3.11 runtime (`LangGraph` / `deepagents`) working alongside external ACP desktop agents.

See [`AGENTS.md`](AGENTS.md) for crate boundaries, architectural invariants, and repository layout.

## Privacy & Local-First Boundaries

| Surface                           | What Runs Here                                                                                        | Network Activity                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **Core Workspace & On-Device AI** | Spaces, SQLite, LanceDB embeddings, dictation, diarization, stem split, TTS, OCR, image/video editing | **Offline** (no account required)                           |
| **Opt-In Cloud & Providers**      | Your configured AI providers, Ollama/local endpoints, ACP agents, or optional Knovum account features | Sends only the explicit request context you choose to invoke |

- **Isolated credential storage** — Provider keys and gateway tokens live in separate `secrets.db` and `local_gateway.db` files (`0600` on Unix, `journal_mode=DELETE` so secrets never linger in WAL sidecars, excluded from backups and blocked from general renderer reads).
- **SHA-256 verified local models** — Models download only on first use, verify against pinned SHA-256 digests with persisted receipts, and can be removed anytime in Settings.
- **Minimal opt-out telemetry** — Knovum sends one anonymous daily `app_started` ping (`installId`, `appVersion`, `platform`, `locale` — zero workspace content, prompts, or filenames) that can be turned off in Settings. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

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

## FAQ

<details>
<summary><strong>Does Knovum work offline without an account?</strong></summary>

Yes. Editing, canvas organization, hybrid keyword and semantic search, Voice to Inbox dictation, transcription, OCR, speech synthesis, and local image/video tools all run on your device without an account. Only actions you send to a cloud AI provider or optional cloud features use the network.

</details>

<details>
<summary><strong>Can I bring in my existing notes and canvases?</strong></summary>

Yes. Import Markdown, PDFs, Office documents, images, audio, and video directly. Import and export canvases with the open **JSON Canvas** format (`.canvas`), or move an entire Space with its assets, relations, and citations as a portable Space package.

</details>

<details>
<summary><strong>What should I do if macOS or Windows shows a first-launch security prompt?</strong></summary>

Releases are not yet Apple-notarized or Authenticode-signed, so macOS Gatekeeper and Windows SmartScreen ask you to confirm the first launch.

- **macOS:** Open **System Settings → Privacy & Security**, locate **"Knovum" was blocked to protect your Mac**, click **Open Anyway**, and confirm once.
- **Windows:** In the SmartScreen prompt, click **More info → Run anyway**.

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS Privacy and Security settings showing the Open Anyway confirmation for Knovum." />

</details>

<details>
<summary><strong>Can I use Ollama or my own AI provider?</strong></summary>

Yes. Connect Ollama, any OpenAI-compatible local endpoint, major cloud providers, or desktop agents installed on your machine over ACP. None of the built-in on-device media or search capabilities require Ollama.

</details>

<details>
<summary><strong>Is Knovum free and open source?</strong></summary>

Yes. Knovum is released under the [MIT License](LICENSE). You can use, inspect, modify, and build it freely under the terms of the license.

</details>

## Build from Source

Requires **Node.js 22.13+** (with Corepack), the Rust toolchain pinned in `rust-toolchain.toml`, and **uv** on **macOS** or **Windows (x64)**. Build scripts automatically fetch the SHA-256-pinned prebuilt `knovum-inference-runtime` and FFmpeg binaries on macOS and Windows (and currently panic on Linux until Linux packaging lands); native CMake/LLVM/Protobuf toolchains are only needed when building local inference suppliers from source (see [CONTRIBUTING.md](CONTRIBUTING.md)).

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
| `pnpm e2e`                     | WebdriverIO end-to-end suite against a debug build                    |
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
