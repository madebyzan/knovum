<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="104" height="104" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>Think spatially. Prove every claim.</strong></p>

  <p>
    A native, local-first desktop AI workspace for deep reading, visual thinking, and verifiable research.
    <br />
    Everything stays on your machine — no account, no cloud lock-in.
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <img src="https://img.shields.io/badge/macOS-14%2B-111111?logo=apple&logoColor=white" alt="macOS 14+ (Apple Silicon and Intel)" />
    <img src="https://img.shields.io/badge/Windows-10%202004%2B-0078D6?logo=windows&logoColor=white" alt="Windows 10 2004+ (x64)" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>Website</strong></a> ·
    <a href="#install"><strong>Install</strong></a> ·
    <a href="#why-knovum">Why Knovum</a> ·
    <a href="#core-capabilities">Capabilities</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#build-from-source">Build from source</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop workspace showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an AI answer with clickable source citations." />

<p align="center">
  <sub>
    Recognized by <strong>Konva</strong> (Official Showcase) · <strong>Reka UI</strong> (Official Showcase) ·
    <strong>KaTeX</strong> (Official Users) · <strong>sherpa-onnx</strong> (Official Reference) ·
    <strong>ACP</strong> (Official Clients) · <strong>JSON Canvas</strong> · <strong>audio.cpp</strong>
  </sub>
</p>

## Why Knovum

Knowledge tools force a bad trade-off. Cloud AI notebooks synthesize fast, but trap your library behind an account and silently serve stale claims when your files change. Plain Markdown vaults keep files local, but box thinking into linear text with no spatial canvas or native media intelligence. Cloud whiteboards give you space to think, but lock your ideas inside SaaS drawings.

Knovum refuses that split. It brings **spatial thinking**, **revision-locked citations**, **on-device media intelligence**, and **open local-agent protocols** into one native desktop workspace you own outright.

| Dimension             | **Knovum (Local-first)**                                      | Cloud AI Notebooks                  | Markdown Vaults                    | Cloud Whiteboards             |
| --------------------- | ------------------------------------------------------------- | ----------------------------------- | ---------------------------------- | ----------------------------- |
| Storage & Offline     | Local SQLite, LanceDB, and plain files on disk; works offline | Account-gated cloud storage         | Local files; offline-capable       | Cloud-only SaaS boards        |
| Spatial Canvas        | Infinite Konva canvas + Mind Map + open `.canvas` exchange    | Linear chat and source sidebar      | Linear files or basic graph view   | Spatial board; locked formats |
| Citation Verification | Revision-locked PDF/audio jumps with stale-claim detection    | Cloud-grounded; no local disk guard | Manual links only                  | None                          |
| On-Device Media AI    | Built-in local ASR, diarization, vocal split, TTS, OCR, video | Cloud transcription only            | External plugins required          | None                          |
| Agent Protocols       | Native ACP client + loopback MCP OAuth 2.1 (`127.0.0.1`)      | Closed web interface                | Community scripts and file plugins | Proprietary REST APIs         |

## Install

On macOS, install with Homebrew:

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

Or download the latest installer directly from **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)**.

| Platform | Support Status            | Requirement                           | Installer                        |
| -------- | ------------------------- | ------------------------------------- | -------------------------------- |
| macOS    | First-class               | macOS 14 or later, Apple Silicon      | `Knovum_<version>_aarch64.dmg`   |
| macOS    | First-class               | macOS 14 or later, Intel              | `Knovum_<version>_x64.dmg`       |
| Windows  | First-class               | Windows 10 version 2004 or later, x64 | `Knovum_<version>_x64-setup.exe` |
| Linux    | Full adaptation in review | Desktop Linux (x64)                   | Source build (tracking in repo)  |

> Windows on ARM is not supported yet. After installation, in-app updates are verified against the release signature.

<details>
<summary><strong>First-launch security prompt on macOS / Windows</strong></summary>

Builds are not yet Apple-notarized or Authenticode-signed, so macOS Gatekeeper and Windows SmartScreen ask for confirmation on first launch.

On macOS, open **System Settings → Privacy & Security**, locate **"Knovum" was blocked to protect your Mac**, click **Open Anyway**, and confirm once. Subsequent launches open directly.

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS Privacy and Security settings showing the Open Anyway confirmation for Knovum." />

</details>

## Core Capabilities

### Spatial Thinking & Side-by-Side Research

- **Infinite Canvas & Mind Map** — Lay out PDFs, notes, webpages, audio, video, images, and code on one Konva canvas; switch to Mind Map or connect typed knowledge objects (`Concept`, `Question`, `Claim`, `Evidence`, `Experiment`, `Decision`) with semantic relations.
- **Built-In Right-Sidebar Browser** — Research live web pages beside your canvas with per-Space tab isolation, in-page search, origin zoom, downloads, and one-click clipping.
- **Zero-Friction Capture & Open Formats** — Drop thoughts or clips into your Inbox from anywhere with `Cmd/Ctrl+Shift+K`, exchange canvases via open **JSON Canvas** (`.canvas`), or move an entire Space with assets and citations as a portable `.knovumspace` archive.

### Revision-Locked Citations & Offline Hybrid Search

- **Jump Straight to the Proof** — Every synthesized answer links directly to the exact PDF page highlight, audio/video timestamp, or note heading it relied on.
- **Derivation Receipts & Revision Guard** — Generated notes and media record their exact inputs, source revisions, and model metadata. When an underlying file changes on disk, Knovum flags affected claims before you cite stale numbers.
- **Offline Hybrid Search (`Cmd/Ctrl+Shift+F`)** — One local query searches PDFs, transcripts, OCR'd scans, web clips, and notes across every Space by exact phrase (SQLite FTS5) and meaning (LanceDB + local-only `Qwen3-Embedding-0.6B`) with zero bytes leaving your machine.

### Built-In Offline Media & Publishing Studio

- **Voice & Audio Intelligence** — Hold `Cmd/Ctrl+Shift+Space` for system-wide local Whisper dictation; run multi-speaker diarization (`Pyannote` + `Qwen3-ASR`), `HTDemucs` vocal/accompaniment separation, and Speech Studio narration, dubbing, and voice cloning completely offline.
- **Visual & Video Workbench** — Extract text from scans with local Vision OCR, split foreground/depth layers and upscale images locally, or edit timelines with proxy playback and burned-in subtitles.
- **Publishing Studio & Browser Companion** — Turn verified research into formatted exports (DOCX, PDF, PPTX, HTML, Markdown) or publish directly with the Manifest V3 companion ([`browser-extension/`](browser-extension/README.md)).

### Open to Your Local Agents. Closed to the Cloud.

- **Builtin Agent & ACP Desktop Agents** — Run Knovum's bundled Python agent for read-only research and validated atomic edits, or delegate tasks to desktop agents already installed on your machine over the **Agent Client Protocol (ACP)**.
- **Loopback-Only MCP Gateway** — Expose selected Spaces to any MCP-compatible client at `http://127.0.0.1:47821/mcp` (off by default under **Settings → Local Access**). Clients authenticate via native **OAuth 2.1 (PKCE S256)** approval with explicit per-Space scopes (`Read-only`, `Capture`, or `Read & write`) and instant revocation.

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

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing the Vue 3 renderer, Tauri 2 Rust core, isolated local inference worker, and bundled Python agent runtime." />
  </picture>
</p>

- **Renderer (Vue 3 + TypeScript + Konva)** — Spatial canvas, Mind Map, editors, right-sidebar native browser, and media workbenches wired through generated typed contracts.
- **Rust Core (Tauri 2 + SQLite + LanceDB)** — Owns workspace state, full-text and vector indexing, derivation receipts, OS integration, and the loopback MCP/Local Access gateway.
- **Isolated Local Inference Worker** — Runs embeddings (`Candle`), audio/speech (`whisper.cpp`, `audio.cpp`, `sherpa-onnx`), and vision (`ONNX Runtime`) out-of-process with Metal acceleration on Apple Silicon.
- **Bundled Python Agent Runtime** — Executes planning, read-only research, and atomic change-set proposals alongside external ACP desktop agents.

See [`AGENTS.md`](AGENTS.md) for module boundaries, architectural invariants, and repository layout.

## On-Device AI & Privacy Boundary

| Boundary                                | What Runs Here                                                                                       | Data Leaving Your Machine                         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Always Local (No Account Needed)**    | Canvas, notes, FTS5 + LanceDB embeddings, dictation, diarization, vocal split, TTS, OCR, image/video | **None**                                          |
| **Optional AI Providers (Your Choice)** | OpenAI, Anthropic, Gemini, DeepSeek, Qwen, Ollama, any OpenAI-compatible endpoint, or ACP agents     | Only the explicit task context you choose to send |

- **Zero account, zero Knovum cloud** — Your Spaces, databases, search indexes, and assets stay in local application data.
- **Isolated credentials** — Provider keys and gateway tokens live in separate `secrets.db` and `local_gateway.db` files (`0600` on Unix, read-only to the Rust core, excluded from backups and logs).
- **Verified model weights** — Local models download only on first use, verify against pinned SHA-256 digests, and can be deleted anytime in Settings. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for full details.

<details>
<summary><strong>On-device model catalog &amp; <code>HF_ENDPOINT</code> mirror setup</strong></summary>

| Capability                       | Model                                                        | Runtime                 |
| -------------------------------- | ------------------------------------------------------------ | ----------------------- |
| Speech transcription             | Whisper (default) / Qwen3-ASR 1.7B + Silero VAD              | whisper.cpp / audio.cpp |
| Speaker diarization              | Pyannote 3.0 + ERes2Net                                      | sherpa-onnx             |
| Vocal / accompaniment separation | HTDemucs                                                     | audio.cpp               |
| Speech synthesis & voice cloning | MOSS-TTS-Nano, VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 | audio.cpp               |
| Word-level transcript alignment  | Qwen3 Forced Aligner                                         | audio.cpp               |
| Semantic-search embeddings       | Qwen3-Embedding-0.6B                                         | Candle                  |
| Background removal               | BiRefNet, BEN2, IS-Net Anime                                 | ONNX Runtime            |
| Image upscaling & repair         | Real-ESRGAN, Big LaMa                                        | ONNX Runtime            |
| Smart selection & depth          | MobileSAM, SAM 2.1 Hiera-Tiny, Depth Anything V2             | ONNX Runtime            |
| Optical character recognition    | PP-OCRv6 small                                               | ONNX Runtime            |

If your network restricts access to `huggingface.co`, set `HF_ENDPOINT` to a mirror (for example `https://hf-mirror.com`) and restart Knovum:

```bash
# macOS / Linux (~/.zshrc or ~/.bashrc)
export HF_ENDPOINT="https://hf-mirror.com"

# Windows (Command Prompt)
setx HF_ENDPOINT "https://hf-mirror.com"
```

</details>

## Build from Source

Requires **Node.js 22.13+** (with Corepack), the Rust toolchain in `rust-toolchain.toml`, and **uv**. The precompiled `knovum-inference-runtime` downloads automatically during dev setup — native CMake/LLVM/Protobuf toolchains are only needed if you opt into building local inference suppliers from source (see [CONTRIBUTING.md](CONTRIBUTING.md)).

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
| `pnpm check`                   | Full quality gate across web, Rust, and Python                        |
| `pnpm check:web`               | Typecheck, oxlint, dependency-cruiser, Vitest, knip, jscpd, and oxfmt |
| `pnpm check:rust`              | `cargo fmt`, `clippy -D warnings`, and workspace tests                |
| `pnpm check:python`            | `ruff`, strict `mypy`, and `pytest` for the Agent runtime             |
| `pnpm check:docs`              | Validate repository documentation paths and structure                 |
| `pnpm build:browser-extension` | Build the Manifest V3 Publishing Studio browser companion             |
| `pnpm package`                 | Build release desktop bundles for the current platform                |

**Documentation & Governance:** [Contributing](CONTRIBUTING.md) · [Architecture (`AGENTS.md`)](AGENTS.md) · [Support](SUPPORT.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

## License & Star History

Released under the [MIT License](LICENSE). Third-party components retain their respective licenses.

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>

<p align="center"><em>Own your library. Prove every idea.</em></p>
