<div align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest">
    <img src="static/readme/banner.png" width="100%" alt="Knovum — local-first desktop AI knowledge workspace" />
  </a>

  <h1>AI answers you can audit back to the byte.</h1>

  <p>
    An MIT-licensed, local-first Rust &amp; Tauri desktop workspace unifying an infinite spatial canvas, SQLite FTS5 + LanceDB hybrid search, a typed knowledge graph, a native sidebar browser, on-device speech &amp; vision runtimes, and revision-locked Derivation Receipts.
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://github.com/madebyzan/knovum/actions/workflows/quality.yml/badge.svg" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <img src="https://img.shields.io/badge/macOS%20%7C%20Windows-native-111111" alt="macOS and Windows native builds" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>Website</strong></a> ·
    <a href="#install"><strong>Install</strong></a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#loopback-agent-gateway">MCP &amp; ACP</a> ·
    <a href="#on-device-ai-and-privacy">Privacy</a> ·
    <a href="#build-from-source">Build from source</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop workspace showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an answer with revision-locked source citations." />

## Install

**[Download the latest release](https://github.com/madebyzan/knovum/releases/latest)** — or install on macOS via Homebrew:

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

| Platform | Target / Requirement | Status | Installer |
| :--- | :--- | :--- | :--- |
| **macOS** | macOS 14+ (Apple Silicon) | First-class | `Knovum_<version>_aarch64.dmg` |
| **macOS** | macOS 14+ (Intel) | First-class | `Knovum_<version>_x64.dmg` |
| **Windows** | Windows 10 2004+ (x64) | First-class | `Knovum_<version>_x64-setup.exe` |
| **Linux** | Desktop & native inference runtime | Adaptation in progress | Not yet packaged |

<details>
<summary><strong>First-launch signing notice (macOS Gatekeeper / Windows SmartScreen)</strong></summary>

Releases are not yet notarized by Apple or Authenticode-signed, so the OS asks you to confirm the first launch. Subsequent in-app updates are verified against the release signature.

On macOS, open **System Settings → Privacy & Security**, locate **"Knovum" was blocked to protect your Mac**, click **Open Anyway**, and confirm with your administrator password.

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS Privacy & Security settings showing the Open Anyway confirmation for Knovum." />

</details>

## Why Knovum

Research breaks across disconnected tools: files sit in one app, web tabs in another, transcripts in a third, and AI summaries quietly lose track of what they quoted the moment a source changes. Knovum brings the entire workflow into one local-first desktop runtime with open formats on disk and **Derivation Receipts** pinned to exact source revisions.

- **Spatial canvas & typed knowledge graph:** 60fps Konva infinite canvas with sections, groups, tags, Saved Views, Mind Map, bidirectional `[[WikiLinks]]`, typed objects (**Concept, Question, Claim, Evidence, Experiment, Decision**), semantic relations (`supports`, `contradicts`, `answers`, `depends on`, `supersedes`, `derives from`), knowledge checks, and open **JSON Canvas** (`.canvas`) + `.knovumspace` portability.
- **Native sidebar browser & capture:** Built-in right-sidebar browser with per-space tab isolation, in-page search, origin zoom, downloads, and direct clipping; global Quick Capture (`Cmd/Ctrl+Shift+K`); system-wide local Whisper dictation (`Cmd/Ctrl+Shift+Space`); PDF, Office, code, web, and video ingestion.
- **Hybrid local search & mutation-aware provenance:** Global search (`Cmd/Ctrl+Shift+F`) fusing **SQLite FTS5** with **LanceDB** local-only embeddings (RRF). Citations jump straight to the exact PDF page highlight, audio timestamp, or note heading — and automatically flag as detached when an upstream source changes.
- **Media, offline voice & Publishing Studio:** Rich text/Markdown editing and multi-format export (DOCX, PDF, PPTX, HTML, Markdown, TXT), local Speech Studio (audiobooks, pronunciation lexicons, narration, dubbing, vocal separation, cloning/design), absolute-time video workbench, ONNX vision/OCR tools, and Publishing Studio paired with the Chrome Manifest V3 companion (`browser-extension/`).
- **Loopback agent gateway (MCP OAuth 2.1 + ACP):** Bundled Python Builtin Agent sidecar with validated atomic change sets, external desktop ACP agents, and a per-Space scoped loopback MCP server (`127.0.0.1:47821`).

## Architecture

Knovum enforces strict acyclic boundaries between UI interaction, privileged Rust core, zero-secret compute subprocesses, and local persistence:

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing presentation layer, Rust core runtime, isolated on-device subprocesses, local persistence, and external trust boundaries." />
  </picture>
</div>

- **Presentation layer (`src/`):** Vue 3, TypeScript, Konva, TipTap, Markmap, and Tailwind CSS v4 (with multi-language UI under `src/locales/README.md`), talking to Rust strictly through generated typed contracts.
- **Core runtime (`src-tauri/`):** Knowledge graph engine, AI orchestrator & approval policy, Typst/FFmpeg document & media runtime, and loopback MCP/HTTP gateway.
- **Isolated subprocesses (zero secret access):** Dedicated `inference-worker` (Candle, ONNX Runtime, `whisper.cpp`, `audio.cpp`) and bundled Python `knovum-agent` sidecar (`python/README.md`).
- **Local persistence:** SQLite (`sqlx` + FTS5) as single source of truth, LanceDB local vector index, and owner-only `0600` secrets vault.

Enforced repository invariants live in [AGENTS.md](AGENTS.md), `.dependency-cruiser.cjs`, `src/styles/tokens.css`, `src-tauri/src/architecture_tests.rs`, and `python/tests/test_architecture.py`.

## Loopback agent gateway

Enable **Settings → Local Access** to expose your local Spaces over `http://127.0.0.1:47821/mcp`. Clients supporting MCP OAuth 2.1 (RFC 9728 / RFC 8414 discovery, Dynamic Client Registration, PKCE S256) need only the URL — Knovum brings a native approval dialog to the foreground where you pick `Read-only`, `Capture`, or `Read & write` and scope access to specific Spaces:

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
<summary><strong>Static bearer token config (for clients without OAuth 2.1)</strong></summary>

Issue a scoped token (displayed once) under **Settings → Local Access**:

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

## On-device AI and privacy

Editing, hybrid search, transcription, OCR, speech synthesis, and vision tools run completely offline **without an AI account**. Model weights download on demand, verify against pinned SHA-256 digests, and can be removed anytime in Settings.

| Domain | Runtime | Execution Boundary |
| :--- | :--- | :--- |
| Hybrid semantic embeddings | Candle + LanceDB | Permanently local-only (never sent to cloud) |
| Speech transcription, alignment & separation | `whisper.cpp` / `audio.cpp` / `sherpa-onnx` | Local on-device |
| Speech synthesis, cloning & design | `audio.cpp` | Local on-device |
| Vision editing & document OCR | ONNX Runtime | Local on-device |
| Answers, synthesis & agent reasoning | BYOK / Ollama / OpenAI-compatible / ACP | Your chosen local endpoint or cloud provider |

For reasoning and generation, connect Ollama, any OpenAI-compatible endpoint, or your own API key (OpenAI, Anthropic, Google Gemini, DeepSeek, Qwen, OpenRouter, and more), or delegate to an installed ACP desktop agent.

<details>
<summary><strong>Downloadable on-device model catalog &amp; <code>HF_ENDPOINT</code> mirror setup</strong></summary>

| Capability | Models | Runtime |
| :--- | :--- | :--- |
| Speech transcription | Whisper (default) / Qwen3-ASR 1.7B + Silero VAD | `whisper.cpp` / `audio.cpp` |
| Speaker diarization | Pyannote 3.0 + ERes2Net | `sherpa-onnx` |
| Vocal / accompaniment separation | HTDemucs | `audio.cpp` |
| Speech synthesis, voice cloning & design | MOSS-TTS-Nano, VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 | `audio.cpp` |
| Word-level transcript alignment | Qwen3 Forced Aligner | `audio.cpp` |
| Semantic-search embeddings | Qwen3-Embedding-0.6B | Candle + LanceDB |
| Background removal | BiRefNet, BEN2, IS-Net Anime | ONNX Runtime |
| Image upscaling | Real-ESRGAN | ONNX Runtime |
| Inpainting / repair | Big LaMa | ONNX Runtime |
| Smart selection | MobileSAM, SAM 2.1 Hiera-Tiny | ONNX Runtime |
| Relative depth | Depth Anything V2 | ONNX Runtime |
| Text recognition (scans & screenshots) | PP-OCRv6 small | ONNX Runtime |

Embeddings and transcription use Metal on Apple Silicon. On networks with restricted access to `huggingface.co`, set `HF_ENDPOINT="https://hf-mirror.com"` before launching Knovum (weights remain verified against pinned SHA-256 digests):

- **macOS:** `echo 'export HF_ENDPOINT="https://hf-mirror.com"' >> ~/.zshrc && source ~/.zshrc`
- **Windows:** `setx HF_ENDPOINT "https://hf-mirror.com"` (or **Win + R → `sysdm.cpl` → Advanced → Environment Variables**)

</details>

- **Local storage:** Spaces, databases, indexes, and backups stay on disk (`~/Library/Application Support/com.zand.knovum` on macOS, `%APPDATA%\com.zand.knovum` on Windows).
- **Isolated secrets vault:** Keys and gateway tokens live in dedicated `secrets.db` / `local_gateway.db` files (`0600` on macOS), excluded from backups, read strictly by the Rust core, and never exposed to logs, frontend state, the Python sidecar, or MCP clients.
- **Zero content telemetry:** Cloud calls send only the context needed for the task you trigger; optional cloud endpoints are off by default. See [PRIVACY.md](PRIVACY.md) for full details including the minimal anonymous daily install counter.

## Build from source

Supported macOS and Windows targets automatically fetch the SHA-256-verified precompiled `knovum-inference-runtime` archive — no local C++ inference compilation is required for everyday development.

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| Command | Purpose |
| :--- | :--- |
| `pnpm desktop:dev` | Run the desktop app with the Agent environment prepared |
| `node scripts/checks/run.mjs fast --changed` | Fast targeted verification while iterating |
| `pnpm check` | Full quality gate (web, Rust, Python, docs integrity) |
| `pnpm check:docs` | Verify Markdown links, source paths, and retired terms |
| `pnpm package` | Build desktop installers for the current platform |

See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites and workflow, [scripts/README.md](scripts/README.md) for packaging and Windows `MAX_PATH` notes, [SECURITY.md](SECURITY.md) for private vulnerability reporting, [SUPPORT.md](SUPPORT.md) for troubleshooting, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community standards.

## License & star history

Released under the [MIT License](LICENSE). Third-party components retain their own licenses.

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
