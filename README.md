<div align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest">
    <img src="static/readme/banner.png" width="100%" alt="Knovum — local-first desktop AI knowledge workspace" />
  </a>

  <h1>AI answers you can audit back to the byte.</h1>

  <p>
    A local-first desktop workspace that connects notes, PDFs, web pages, and recordings on an infinite canvas —
    with revision-locked citations, Derivation Receipts, on-device speech &amp; vision runtimes, and a loopback MCP OAuth 2.1 gateway.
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
    <a href="https://github.com/madebyzan/knovum/releases/latest"><strong>Download</strong></a> ·
    <a href="#how-knovum-works">How it works</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#local-first-and-privacy">Privacy</a> ·
    <a href="#build-from-source">Build from source</a> ·
    <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

## Why Knovum

Research workflows break across disconnected tools: files live in one app, web tabs in another, transcripts in a third, and AI summaries quietly lose track of what they quoted the moment a source changes.

Knovum unifies **spatial thinking, hybrid local retrieval, a typed knowledge graph, a native sidebar browser, media & publishing studios, and local/BYOK AI agents** inside one MIT-licensed Rust & Tauri desktop runtime. Your library stays on disk in open formats, and every AI answer or generated deliverable carries a **Derivation Receipt** pinned to the exact source revision behind it.

<img src="static/readme/screenshot.png" width="100%" alt="Knovum desktop workspace showing sources, claims, evidence, and a brief connected on an infinite canvas alongside an answer with source citations." />

## How Knovum works

<div align="center">
  <img src="static/readme/source-to-work.png" width="100%" alt="Knowledge workflow: collect sources, connect ideas, ask verifiable questions, and create traceable work." />
  <sub>From scattered material to connected knowledge and source-traceable output.</sub>
</div>

### Capture and read side-by-side

- **Native right-sidebar browser:** Research web pages directly inside a Space with per-space tab isolation, in-page search, origin zoom, downloads, and instant clipping into your workspace.
- **Quick Capture & global dictation:** Capture thoughts from anywhere via `Cmd/Ctrl+Shift+K`, or hold `Cmd/Ctrl+Shift+Space` to transcribe speech locally with Whisper into any active app.
- **Multi-format ingestion:** Drop in PDFs, Office documents, code, images, audio, video, or links to web pages and videos. Recordings transcribe locally with timestamps and speaker diarization.

### Spatial canvas, mind maps, and typed knowledge graph

- **Infinite canvas:** Arrange notes, documents, media, and web clips on a 60fps [spatial canvas](https://knovum.app/spatial-canvas) with sections, groups, tags, outlines, Saved Views, and an Inbox for untriaged captures.
- **Structured thinking without lock-in:** Use built-in knowledge object types (**Concept, Question, Claim, Evidence, Experiment, Decision**) or define custom schemas; link them with typed semantic relations (`supports`, `contradicts`, `answers`, `depends on`, `supersedes`, `derives from`) and bidirectional `[[WikiLinks]]`.
- **Mind maps & knowledge checks:** Visualize structure as interactive mind maps, and run checks to surface unsupported claims, ungrounded evidence, or notes whose upstream sources have drifted.
- **Open portability:** Import and export canvases via the open **JSON Canvas** (`.canvas`) format, or package an entire Space — content, assets, relations, derivations, and citations — into a portable `.knovumspace` archive.

### Hybrid local search and mutation-aware provenance

- **Local hybrid retrieval:** Press `Cmd/Ctrl+Shift+F` to search within a Space or across your entire library using **SQLite FTS5** combined with **LanceDB** local-only vector embeddings (RRF fusion).
- **Revision-locked citations:** [Verifiable AI answers](https://knovum.app/verifiable-ai) link directly to the source PDF page (with passage highlight), audio timestamp, or note heading.
- **Derivation Receipts:** Citations and generated outputs bind to the exact source revision they quoted. When an upstream source is edited, affected citations flag as detached instead of silently misattributing stale text.

### Media, offline voice, and Publishing Studio

- **Rich editing & export:** Write in rich text or Markdown with tables, inline citations, and exports to DOCX, PDF, PPTX, HTML, Markdown, and TXT.
- **[Speech Studio & offline voice](https://knovum.app/offline-voice):** Produce audiobooks with speaker roles and pronunciation lexicons, narration, dubbing, vocal/accompaniment separation, voice cloning, and voice design locally.
- **Video & vision tools:** Edit on an absolute-time timeline with burned-in subtitles, or run on-device background removal, upscaling, inpainting, segmentation, depth estimation, and OCR.
- **Publishing Studio & Chrome companion:** Turn Space selections into platform-ready drafts and publish via the built-in Publishing Studio paired with the Manifest V3 companion extension (`browser-extension/`) over the local HTTP bridge.

## Loopback agent gateway (MCP OAuth 2.1 + ACP)

Knovum ships a **Builtin Agent** running in a bundled Python sidecar that plans with todos, inspects your Space, and applies validated atomic change sets. You can also connect already-installed desktop Agents through the **Agent Client Protocol (ACP)** with their own credentials and tools.

To expose your local Spaces to external desktop Agents, enable the loopback-only [MCP server](https://knovum.app/mcp) at `http://127.0.0.1:47821/mcp` under **Settings → Local Access**:

- **Interactive OAuth 2.1 (recommended):** Clients supporting MCP OAuth (RFC 9728 / RFC 8414 discovery, Dynamic Client Registration, PKCE S256) only need the endpoint URL. On sign-in, Knovum brings a native approval dialog to the foreground where you pick the access level (`Read-only`, `Capture`, or `Read & write`) and scope it to specific Spaces.

```json
{
  "mcpServers": {
    "knovum": {
      "url": "http://127.0.0.1:47821/mcp"
    }
  }
}
```

- **Static bearer token:** For clients that only support static headers, issue a scoped token (displayed once) under **Settings → Local Access**:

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

## On-device AI and BYOK boundary

Canvas editing, hybrid search, transcription, OCR, speech synthesis, and image tools run locally **without an AI account**. Model weights download on demand, verify against pinned SHA-256 digests, and can be removed anytime in Settings.

| Domain                                       | Local Runtime                               | Execution Boundary                           |
| :------------------------------------------- | :------------------------------------------ | :------------------------------------------- |
| Hybrid semantic embeddings                   | Candle + LanceDB                            | Permanently local-only (never sent to cloud) |
| Speech transcription, alignment & separation | `whisper.cpp` / `audio.cpp` / `sherpa-onnx` | Local on-device                              |
| Speech synthesis, cloning & design           | `audio.cpp`                                 | Local on-device                              |
| Vision editing & document OCR                | ONNX Runtime                                | Local on-device                              |
| Answers, synthesis & agent reasoning         | BYOK / Ollama / OpenAI-compatible / ACP     | Your chosen local endpoint or cloud provider |

<details>
<summary><strong>Full downloadable on-device model &amp; runtime catalog</strong></summary>

| Capability                               | Models                                                       | Runtime                     |
| :--------------------------------------- | :----------------------------------------------------------- | :-------------------------- |
| Speech transcription                     | Whisper (default) / Qwen3-ASR 1.7B + Silero VAD              | `whisper.cpp` / `audio.cpp` |
| Speaker diarization                      | Pyannote 3.0 + ERes2Net                                      | `sherpa-onnx`               |
| Vocal / accompaniment separation         | HTDemucs                                                     | `audio.cpp`                 |
| Speech synthesis, voice cloning & design | MOSS-TTS-Nano, VoxCPM2, IndexTTS2, Qwen3-TTS, Fun-CosyVoice3 | `audio.cpp`                 |
| Word-level transcript alignment          | Qwen3 Forced Aligner                                         | `audio.cpp`                 |
| Semantic-search embeddings               | Qwen3-Embedding-0.6B                                         | Candle + LanceDB            |
| Background removal                       | BiRefNet, BEN2, IS-Net Anime                                 | ONNX Runtime                |
| Image upscaling                          | Real-ESRGAN                                                  | ONNX Runtime                |
| Inpainting / repair                      | Big LaMa                                                     | ONNX Runtime                |
| Smart selection                          | MobileSAM, SAM 2.1 Hiera-Tiny                                | ONNX Runtime                |
| Relative depth                           | Depth Anything V2                                            | ONNX Runtime                |
| Text recognition (scans & screenshots)   | PP-OCRv6 small                                               | ONNX Runtime                |

Embeddings and transcription use Metal on Apple Silicon. None of the capabilities above require Ollama or another model server.

</details>

**Supported model providers (BYOK & local):** OpenAI · Anthropic · Google Gemini · DeepSeek · Qwen · Zhipu · Moonshot · Doubao · MiniMax · StepFun · SiliconFlow · Mistral · Groq · Grok · Together · OpenRouter · Kling · Ollama · any OpenAI-compatible endpoint.

## Local-first and privacy

Your library — Spaces, files, SQLite databases, LanceDB indexes, and backups — lives directly on your machine (`~/Library/Application Support/com.zand.knovum` on macOS, `%APPDATA%\com.zand.knovum` on Windows).

- **Isolated secrets vault:** API keys and local gateway credentials live in dedicated `secrets.db` and `local_gateway.db` files (restricted to owner-only `0600` permissions on macOS), excluded from backups, read strictly by the Rust core, and never exposed to logs, frontend state, the Python agent sidecar, or MCP clients.
- **Explicit network boundary:** When you invoke a cloud model, only the context required for that task is sent to the provider you chose. Optional cloud/sync endpoints remain off by default.
- **Transparent privacy policy:** Knovum collects zero content or usage telemetry; see [PRIVACY.md](PRIVACY.md) for exact storage paths, uninstall behavior, and disclosure of the minimal anonymous daily install counter.

## Architecture

Knovum separates UI interaction, privileged Rust core, isolated compute subprocesses, and local persistence into strict acyclic layers:

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum system architecture showing presentation layer, Rust core runtime, isolated on-device subprocesses, local persistence, and external trust boundaries." />
  </picture>
</div>

- **Presentation layer (WebView):** Vue 3, TypeScript, Konva, TipTap, Markmap, and Tailwind CSS v4 (with full multi-language UI under `src/locales/README.md`), communicating with Rust strictly via generated typed contracts.
- **Core runtime (Rust / Tauri 2):** Knowledge graph engine, AI orchestrator & approval policy, Typst/FFmpeg document & media runtime, and loopback MCP/HTTP gateway (`127.0.0.1:47821`).
- **On-device subprocesses (zero secret access):** Dedicated `inference-worker` (Candle, ONNX Runtime, `whisper.cpp`, `audio.cpp`) and bundled Python `knovum-agent` sidecar.
- **Local persistence:** SQLite (`sqlx` + FTS5) as single source of truth, LanceDB local vector index, and isolated secrets vault.

See [AGENTS.md](AGENTS.md), `.dependency-cruiser.cjs`, `src/styles/tokens.css`, and `src-tauri/src/architecture_tests.rs` for enforced repository invariants.

## Download and platform support

| Platform    | Target / Requirement               | Status                 | Installer                        |
| :---------- | :--------------------------------- | :--------------------- | :------------------------------- |
| **macOS**   | macOS 14+ (Apple Silicon)          | First-class            | `Knovum_<version>_aarch64.dmg`   |
| **macOS**   | macOS 14+ (Intel)                  | First-class            | `Knovum_<version>_x64.dmg`       |
| **Windows** | Windows 10 2004+ (x64)             | First-class            | `Knovum_<version>_x64-setup.exe` |
| **Linux**   | Desktop & native inference runtime | Adaptation in progress | Not yet packaged                 |

**[Download the latest release](https://github.com/madebyzan/knovum/releases/latest)** — or install on macOS via Homebrew:

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

<details>
<summary><strong>First-launch signing notice (macOS Gatekeeper / Windows SmartScreen)</strong></summary>

Releases are not yet notarized by Apple or Authenticode-signed, so the OS asks you to confirm the first launch. Subsequent in-app updates are verified against the release signature.

On macOS, open **System Settings → Privacy & Security**, locate the **"Knovum" was blocked to protect your Mac** entry, click **Open Anyway**, and confirm with your administrator password.

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS Privacy & Security settings showing the Open Anyway confirmation for Knovum." />

</details>

## Build from source

Supported macOS and Windows targets automatically fetch the SHA-256-verified precompiled `knovum-inference-runtime` archive during build — no local C++ inference compilation is required for everyday development.

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| Command                                      | Purpose                                                                   |
| :------------------------------------------- | :------------------------------------------------------------------------ |
| `pnpm desktop:dev`                           | Run the desktop app with the Agent environment prepared                   |
| `node scripts/checks/run.mjs fast --changed` | Fast targeted verification while iterating                                |
| `pnpm check`                                 | Full quality gate: web, Rust, Python, and docs integrity                  |
| `pnpm check:docs`                            | Verify Markdown relative links, source path references, and retired terms |
| `pnpm package`                               | Build desktop installers for the current platform                         |

See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites (Node.js 22.13+, `rust-toolchain.toml`, `uv`, optional native supplier tooling) and [scripts/README.md](scripts/README.md) for build scripts, packaging modules, and Windows `MAX_PATH` notes.

## FAQ

<details>
<summary><strong>How is Knovum different from cloud AI notebooks, plain-file graph editors, or standalone whiteboards?</strong></summary>

Cloud AI notebooks keep your library on vendor servers and rarely let you arrange sources spatially; plain-file graph tools and standalone whiteboards leave transcription, hybrid vector search, browser research, and citation provenance fragmented across plugins. Knovum brings spatial canvas thinking, local hybrid search, typed knowledge relations, on-device media/voice runtimes, and revision-locked Derivation Receipts into one MIT-licensed desktop runtime.

</details>

<details>
<summary><strong>Does Knovum work completely offline?</strong></summary>

Yes. Editing, spatial organization, SQLite FTS5 + LanceDB hybrid search, transcription, diarization, OCR, speech synthesis, and image tools all run locally once their models are downloaded. Only requests you route to a cloud LLM provider require internet access.

</details>

<details>
<summary><strong>Can I use Ollama or another local LLM server?</strong></summary>

Yes. Connect Ollama or any OpenAI-compatible local endpoint for answers, synthesis, and the Builtin Agent. The on-device speech, embedding, vision, and OCR capabilities work directly without needing Ollama.

</details>

<details>
<summary><strong>What if local model downloads time out on restricted networks?</strong></summary>

Set the standard `HF_ENDPOINT` environment variable to a mirror such as `https://hf-mirror.com` and restart Knovum. All downloaded weights are still verified against pinned SHA-256 digests.

- **macOS:** Add `export HF_ENDPOINT="https://hf-mirror.com"` to `~/.zshrc`, run `source ~/.zshrc`, and restart Knovum.
- **Windows:** Run `setx HF_ENDPOINT "https://hf-mirror.com"` in Command Prompt (or set it under **Win + R → `sysdm.cpl` → Advanced → Environment Variables**) and restart Knovum.

</details>

<details>
<summary><strong>Can I import and export my existing notes and canvases?</strong></summary>

Yes. Import Markdown, PDFs, Office documents, code, and media directly; exchange spatial boards through the open **JSON Canvas** (`.canvas`) standard; or archive/move an entire Space with assets and citations as a `.knovumspace` package.

</details>

## Contributing & license

Bug reports, focused feature proposals, translations (`src/locales/README.md`), and documentation improvements are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening a pull request. Report security issues privately per [SECURITY.md](SECURITY.md), and see [SUPPORT.md](SUPPORT.md) for usage help.

Knovum is released under the [MIT License](LICENSE). Third-party components retain their own licenses.

## Star history

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
