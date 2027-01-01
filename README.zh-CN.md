<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>空间化思考，每一条结论皆可溯源。</strong></p>

  <p>
    基于 Rust、Tauri 2 与 Vue 3 构建的本地优先原生桌面 AI 知识工作台。
    <br />
    空间画布、版本锁定引用、端侧媒体 AI 与本机回环 MCP / ACP Agent 网关——无需账号即可离线使用。
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=release&color=2563eb" alt="最新版本" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub Stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT 开源协议" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>官网</strong></a> ·
    <a href="#安装"><strong>安装</strong></a> ·
    <a href="#为什么是-knovum">为什么是 Knovum</a> ·
    <a href="#核心能力">核心能力</a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#本地优先与隐私边界">隐私边界</a> ·
    <a href="#从源码构建">源码构建</a> ·
    <a href="README.md">English</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum 桌面工作台截图：无限画布上串联原始资料、论点、证据与产出文稿，右侧展示带原文定位引用的 AI 回答。" />

<p align="center">
  <sub>
    获以下开源生态与标准收录：<strong>Konva</strong>（Showcase）· <strong>Reka UI</strong>（Showcase）·
    <strong>KaTeX</strong>（Users）· <strong>sherpa-onnx</strong>（Reference）·
    <strong>ACP</strong>（Clients）· <strong>JSON Canvas</strong> · <strong>audio.cpp</strong>
  </sub>
</p>

## 安装

macOS 可通过 Homebrew 一键安装：

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

或前往 **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)** 下载最新安装包。

| 平台    | 系统要求                         | 安装包                           |
| ------- | -------------------------------- | -------------------------------- |
| macOS   | macOS 14 及以上（Apple Silicon） | `Knovum_<version>_aarch64.dmg`   |
| macOS   | macOS 14 及以上（Intel）         | `Knovum_<version>_x64.dmg`       |
| Windows | Windows 10 2004 及以上（x64）    | `Knovum_<version>_x64-setup.exe` |

> 桌面端 Linux 完整适配仍在推进中；暂不支持 Windows on ARM。安装后的应用内更新均经过发布签名校验。

<details>
<summary><strong>macOS / Windows 首次启动安全提示说明</strong></summary>

当前发布包尚未完成 Apple 公证或 Windows Authenticode 代码签名，因此首次打开时系统会要求手动确认。在 macOS 上，请前往 **系统设置 → 隐私与安全性**，找到 **已阻止“Knovum”以保护你的 Mac**，点击 **仍要打开** 即可。

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS 隐私与安全性设置中允许打开 Knovum 的操作示意图。" />

</details>

## 为什么是 Knovum

当下的知识工具迫使你做糟糕的取舍：云端 AI 笔记本总结很快，却把资料锁在账号背后，源文件一改，引用就静默失效；纯 Markdown 笔记库保住了本地文件，却把思考困在线性文本里，没有空间画布，也缺乏原生媒体工作台；云端白板给了空间自由，却把你的思考锁死在私有 SaaS 画板里。

Knovum 将**空间化思考**、**版本锁定引用**、**端侧媒体智能**与**开放的本地 Agent 协议**整合进一个真正归你掌控的原生桌面工作台。

| 维度         | **Knovum（本地优先）**                               | 云端 AI 笔记本             | 纯 Markdown 笔记库     | 云端白板               |
| ------------ | ---------------------------------------------------- | -------------------------- | ---------------------- | ---------------------- |
| 存储与离线   | 本地 SQLite、LanceDB 与托管素材文件；支持离线        | 账号绑定的云端存储         | 本地文件；支持离线     | 强依赖云端 SaaS        |
| 空间画布     | 无限 Konva 画布 + 思维导图 + 开放 `.canvas` 互通     | 线性对话与资料侧栏         | 线性文件或基础关系图   | 空间画板；私有格式锁定 |
| 引用与可验证 | 锁定源文件版本的 PDF/音视频定位跳转 + 过期溯源检测   | 仅云端引用；无本地变更守卫 | 仅支持手动双链         | 无                     |
| 端侧媒体 AI  | 内置本地转写、声纹分离、分轨、配音/TTS、OCR 与修图   | 仅支持云端转写             | 依赖零散第三方插件     | 无                     |
| Agent 协议   | 内置 Agent + ACP 桌面 Agent + 本机回环 MCP OAuth 2.1 | 封闭 Web 界面              | 社区脚本与文件读写插件 | 私有云端 API           |

## 核心能力

### 空间画布、思维导图与结构化知识

- **无限画布与场景视图** — 在 Konva 无限画布上自由编排笔记、Markdown、PDF、Office 文档、网页、音视频、图片、代码与 Space Portal；支持自动排版 Section、分组、专注模式与自定义 Scenes 视口书签。
- **双向思维导图与富文本编辑** — 在 TipTap 块级编辑器（`[[WikiLinks]]`、LaTeX 公式、表格、提示块、行内引用）与交互式思维导图之间无缝切换，支持导出 SVG。
- **类型化知识图谱与健康检查** — 内置 `Claim`、`Evidence`、`Question`、`Decision`、`Concept`、`Experiment` 知识对象及语义关系（`supports`、`contradicts`、`depends-on`、`supersedes`、`derives-from` 等），具备版本历史、Inbox 归类建议以及无证据论点/过期溯源自动检测。
- **开放迁移格式** — 支持开放 **JSON Canvas**（`.canvas`）导入导出，并支持将整个 Space 连同素材、关系与引用打包为可迁移的 Space Package。

### 并排深度研究、版本锁定引用与离线检索

- **右侧独立原生浏览器** — 直接在画布旁打开原生 WebView 浏览实时网页，按 Space 隔离标签页，支持桌面/移动端 UA 切换、按域名缩放、响应式设备预设、页内查找、打印与下载状态跟踪。
- **版本锁定引用与派生凭证** — AI 回答中的每处引用都直达精确的 PDF 页码高亮、音视频时间戳或笔记标题；生成的文稿与媒体会记录完整输入与源文件版本，磁盘上的源资料变更时自动标记失效结论。
- **离线混合检索** — 在单个 Space 或全局资料库内本地执行词法（SQLite FTS5）与语义向量（LanceDB + 永久本地 `Qwen3-Embedding-0.6B`）混合检索，工作区内容零字节外发。

### 端侧媒体、语音与发布工作室

- **Voice to Inbox 与音频智能** — 全局快捷键按住说话，本地 Whisper 转写并静默存入 Inbox；离线完成多说话人分离（`Pyannote 3.0` + `ERes2Net` / `CAM++`）、词级时间戳对齐（`Qwen3 Forced Aligner`）以及 `HTDemucs` 人声/伴奏分轨。
- **语音与视频制作** — 支持多章节有声书制作（WAV/MP3/M4B，带发音词典与封面嵌入）、保留原背景音轨的多音轨视频配音，以及字幕烧录视频派生（SRT/WebVTT）。
- **无损修图工作台与本地 OCR** — 裁剪、无损调色、背景抠图（`BiRefNet`、`BEN2`、`IS-Net Anime`）、智能选区（`MobileSAM`、`SAM 2.1`）、局部擦除修复（`Big LaMa`）、超分放大（`Real-ESRGAN`）、相对深度估计（`Depth Anything V2`）与本地 OCR（`PP-OCRv6`）。
- **多平台发布工作室与 Chrome 伴侣扩展** — 基于选中的 Space 资料生成适配多平台的图文/视频草稿并实时预览桌面与移动端效果，支持导出 DOCX/PDF/PPTX/HTML/Markdown；配合 Manifest V3 浏览器扩展（[`browser-extension/`](browser-extension/README.md)）实现网页剪藏、自动预填分发与创作者数据同步。

### 本地 Agent、ACP 与本机回环 MCP

- **内置 Agent 与 ACP 桌面 Agent** — 内置 Python Agent 可只读检索 Space 并提交受校验的原子变更集；同时支持通过 **Agent Client Protocol（ACP）** 直接调用本机已安装的桌面 Agent。
- **仅限本机回环的本地网关** — 在 **设置 → 本地访问** 中按需开启（默认关闭），严格监听 `127.0.0.1:47821`。同时提供 Streamable HTTP **MCP**（`/mcp`，支持原生 **OAuth 2.1 PKCE S256** 弹窗授权）与供浏览器扩展使用的 **Local Bridge**（`/api/v1`）。按 Space 授予 `Read-only`、`Read & Capture` 或 `Read & Write` 权限并随时撤销；`credential` 节点始终保持隐藏。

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
<summary><strong>静态 Bearer Token 配置（适用于暂不支持 OAuth 的 MCP 客户端）</strong></summary>

在 **设置 → 本地访问** 中新建客户端并复制一次性作用域 Token：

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

## 系统架构

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum 系统架构图：展示 Vue 3 渲染层、Tauri 2 Rust 核心层、独立本地推理 Worker 与内置 Python Agent 运行时。" />
  </picture>
</p>

- **渲染层（`src/`）** — Vue 3、TypeScript、Konva 与 TipTap 承载空间画布、思维导图、编辑器、右侧原生 WebView 浏览器与媒体工作台，通过自动生成的强类型 IPC 契约（`ts-rs` + JSON Schema）与核心通信。
- **Rust 核心层（`src-tauri/`）** — Tauri 2 桌面壳与模块化 Rust Workspace Crates，统一掌管 SQLite（`sqlx` + FTS5）、LanceDB 向量索引、派生与溯源状态、备份归档、系统集成以及本机回环 MCP / Bridge 网关。
- **独立本地推理 Worker（`knovum-inference-worker`）** — 进程隔离的 Rust 推理进程，运行语义向量（`Candle`）、音视频语音（`whisper.cpp`、`audio.cpp`、`sherpa-onnx`）与视觉/TTS 模型（`ONNX Runtime`），在 Apple Silicon 上启用 Metal 加速。
- **内置 Python Agent 运行时（`python/`）** — 隔离打包的 Python 3.11 运行时（`LangGraph` / `deepagents`），驱动内置 Agent 并与外部 ACP 桌面 Agent 协同工作。

更多 Crate 边界、架构不变量与目录约定见 [`AGENTS.md`](AGENTS.md)。

## 本地优先与隐私边界

| 运行边界                   | 覆盖能力                                                                   | 网络行为                         |
| -------------------------- | -------------------------------------------------------------------------- | -------------------------------- |
| **核心工作区与端侧 AI**    | Space、SQLite、LanceDB 向量检索、听写、声纹分离、分轨、TTS、OCR、修图与视频 | **完全离线**（无需账号）         |
| **按需启用的云端与服务商** | 你自行配置的 AI 服务商、Ollama/本地接口、ACP Agent 或可选 Knovum 账号功能  | 仅发送你主动触发任务所需的上下文 |

- **凭据强隔离** — API 密钥、服务商凭据与本机网关 Token 保存在独立的 `secrets.db` 与 `local_gateway.db` 中（Unix 下 `0600` 权限，强制 `journal_mode=DELETE` 避免明文残留于 WAL 边车文件，不进入备份且禁止渲染层常规读取）。
- **SHA-256 模型完整性校验** — 端侧模型仅在首次使用对应能力时按需下载，严格校验固定 SHA-256 摘要并落盘校验凭证，可随时在设置中清理。
- **透明的最小化匿名计数** — Knovum 默认每日发送一次匿名 `app_started` 心跳（仅含 `installId`、`appVersion`、`platform`、`locale`，不含任何工作区内容、提示词或文件名），可在设置中随时关闭。详见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。

<details>
<summary><strong>端侧模型清单与 <code>HF_ENDPOINT</code> 镜像配置</strong></summary>

| 能力             | 模型                                                          | 推理引擎                 |
| ---------------- | ------------------------------------------------------------- | ------------------------ |
| 语义检索向量     | Qwen3-Embedding-0.6B                                          | Candle                   |
| 语音转写         | Whisper（`tiny`–`large-v3`）/ Qwen3-ASR + Silero VAD          | whisper.cpp / audio.cpp  |
| 说话人分离       | Pyannote 3.0 + ERes2Net / CAM++                               | sherpa-onnx              |
| 人声 / 伴奏分轨  | HTDemucs                                                      | audio.cpp                |
| 词级时间戳对齐   | Qwen3 Forced Aligner                                          | audio.cpp                |
| 语音合成与克隆   | VoxCPM2、IndexTTS2、Qwen3-TTS、Fun-CosyVoice3 / MOSS-TTS-Nano | audio.cpp / ONNX Runtime |
| 背景移除与抠图   | BiRefNet、BEN2、IS-Net Anime                                  | ONNX Runtime             |
| 图像超分与修复   | Real-ESRGAN、Big LaMa                                         | ONNX Runtime             |
| 智能选区与深度图 | MobileSAM、SAM 2.1 Hiera-Tiny、Depth Anything V2              | ONNX Runtime             |
| 文字识别（OCR）  | PP-OCRv6 small                                                | ONNX Runtime             |

如果网络访问 `huggingface.co` 受限，可配置标准环境变量 `HF_ENDPOINT` 使用镜像源（如 `https://hf-mirror.com`）后重启 Knovum：

```bash
# macOS（写入 ~/.zshrc）
export HF_ENDPOINT="https://hf-mirror.com"

# Windows（命令提示符）
setx HF_ENDPOINT "https://hf-mirror.com"
```

</details>

## 从源码构建

在 **macOS** 或 **Windows（x64）** 上需要 **Node.js 22.13+**（启用 Corepack）、`rust-toolchain.toml` 指定的 Rust 工具链以及 **uv**。构建脚本会自动拉取经 SHA-256 校验的预编译 `knovum-inference-runtime` 与 FFmpeg 二进制；仅在自行从源码编译本地推理后端时才需要 CMake / LLVM / Protobuf（详见 [CONTRIBUTING.md](CONTRIBUTING.md)）。

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| 命令                           | 说明                                                                   |
| ------------------------------ | ---------------------------------------------------------------------- |
| `pnpm desktop:dev`             | 启动桌面端开发模式（自动准备内置 Agent 运行时）                        |
| `pnpm check`                   | 运行 Web、Rust、Python、契约与文档全量质量门禁                         |
| `pnpm check:web`               | 运行类型检查、oxlint、dependency-cruiser、Vitest、knip、jscpd 与 oxfmt |
| `pnpm check:rust`              | 运行 `cargo fmt`、`clippy -D warnings` 与 Rust 工作空间测试            |
| `pnpm check:python`            | 运行内置 Agent 的 `ruff`、严格 `mypy` 与 `pytest`                      |
| `pnpm check:docs`              | 校验仓库文档路径与结构完整性                                           |
| `pnpm build:browser-extension` | 构建 Manifest V3 Chrome 伴侣扩展                                       |
| `pnpm package`                 | 打包当前平台的正式桌面安装包                                           |

**社区治理与文档：** [参与贡献](CONTRIBUTING.md) · [架构规范（`AGENTS.md`）](AGENTS.md) · [支持与排障](SUPPORT.md) · [隐私说明](PRIVACY.md) · [安全策略](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md)

## 开源协议与 Star 趋势

本项目基于 [MIT License](LICENSE) 开源，第三方依赖组件遵循各自原有协议。

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="madebyzan/knovum Star 趋势图" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
