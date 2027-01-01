<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="104" height="104" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>空间化思考，每一条结论皆可溯源。</strong></p>

  <p>
    面向深度阅读、视觉思考与可验证研究的本地优先原生桌面 AI 工作空间。
    <br />
    所有数据留在你的设备上——无需账号，没有云端锁定。
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="最新版本下载" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub Stars" /></a>
    <img src="https://img.shields.io/badge/macOS-14%2B-111111?logo=apple&logoColor=white" alt="macOS 14+（Apple Silicon 与 Intel）" />
    <img src="https://img.shields.io/badge/Windows-10%202004%2B-0078D6?logo=windows&logoColor=white" alt="Windows 10 2004+（x64）" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT 开源协议" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>官网</strong></a> ·
    <a href="#安装与开始"><strong>下载安装</strong></a> ·
    <a href="#为什么是-knovum">为什么是 Knovum</a> ·
    <a href="#核心能力">核心能力</a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#从源码构建">从源码构建</a> ·
    <a href="README.md">English</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum 桌面工作空间截图：无限画布上串联原始资料、论点、证据与产出文稿，右侧展示带原文定位引用的 AI 回答。" />

<p align="center">
  <sub>
    获以下开源生态与标准收录：<strong>Konva</strong>（官方 Showcase）· <strong>Reka UI</strong>（官方 Showcase）·
    <strong>KaTeX</strong>（官方 Users）· <strong>sherpa-onnx</strong>（官方 Reference）·
    <strong>ACP</strong>（官方 Clients）· <strong>JSON Canvas</strong> · <strong>audio.cpp</strong>
  </sub>
</p>

## 为什么是 Knovum

当下的知识工具迫使你做糟糕的取舍：云端 AI 笔记本总结很快，却把资料锁在账号背后，源文件一改，引用就静默失效；纯 Markdown 笔记库保住了本地文件，却把思考困在线性文本里，既没有空间画布，也缺乏原生音视频智能；云端白板给了空间自由，却把你的知识变成锁死在 SaaS 里的绘图。

Knovum 拒绝这种割裂。它把**空间化思考**、**版本锁定的可验证引用**、**离线端侧媒体智能**与**开放的本地 Agent 协议**整合进一个真正归你所有的原生桌面工作空间。

| 维度         | **Knovum（本地优先）**                             | 云端 AI 笔记本           | 纯 Markdown 笔记库         | 云端白板               |
| ------------ | -------------------------------------------------- | ------------------------ | -------------------------- | ---------------------- |
| 存储与离线   | 本地 SQLite、LanceDB 与磁盘文件；离线可用          | 账号绑定的云端存储       | 本地文件；支持离线         | 强依赖云端 SaaS        |
| 空间画布     | 无限 Konva 画布 + 思维导图 + 开放 `.canvas` 互通   | 线性对话与资料侧栏       | 线性文件或基础关系图       | 空间画板；私有格式锁定 |
| 引用与可验证 | 锁定源文件版本的 PDF/音视频定位跳转 + 过期变更提醒 | 仅云端引用；无本地变更守卫 | 仅支持手动双链             | 无                     |
| 端侧媒体 AI  | 内置本地转写、声纹分离、人声分离、TTS、OCR 与视频   | 仅支持云端转写           | 依赖零散第三方插件         | 无                     |
| Agent 协议   | 原生 ACP 客户端 + 本机回环 MCP OAuth 2.1           | 封闭 Web 界面            | 社区脚本与文件读写插件     | 私有云端 API           |

## 安装与开始

macOS 可通过 Homebrew 一键安装：

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

或前往 **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)** 下载最新安装包。

| 平台    | 支持状态     | 系统要求                        | 安装包                           |
| ------- | ------------ | ------------------------------- | -------------------------------- |
| macOS   | 一等支持     | macOS 14 及以上（Apple Silicon） | `Knovum_<version>_aarch64.dmg`   |
| macOS   | 一等支持     | macOS 14 及以上（Intel）         | `Knovum_<version>_x64.dmg`       |
| Windows | 一等支持     | Windows 10 2004 及以上（x64）    | `Knovum_<version>_x64-setup.exe` |
| Linux   | 完整适配推进中 | 桌面端 Linux（x64）             | 支持源码构建（持续推进完整适配） |

> 暂不支持 Windows on ARM。首次安装后，应用内更新均经过发布签名校验。

<details>
<summary><strong>macOS / Windows 首次打开安全提示说明</strong></summary>

当前版本尚未完成 Apple 公证或 Windows Authenticode 代码签名，因此首次启动时系统会要求手动确认。

在 macOS 上，请打开 **系统设置 → 隐私与安全性**，找到 **已阻止“Knovum”以保护你的 Mac**，点击 **仍要打开** 并验证管理员密码，之后即可直接启动。

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS 隐私与安全性设置中允许打开 Knovum 的操作示意图。" />

</details>

## 核心能力

### 空间化思考与并排深度研究

- **无限画布与思维导图** — 在同一块 Konva 无限画布上自由编排 PDF、笔记、网页、音视频、图片与代码；支持切换思维导图，并用语义关系串联类型化知识对象（`Concept`、`Question`、`Claim`、`Evidence`、`Experiment`、`Decision`）。
- **右侧独立原生浏览器** — 直接在画布旁浏览实时网页，按 Space 隔离标签页，支持页内搜索、按域名缩放、下载管理与一键剪藏。
- **零摩擦收集与开放格式** — 任意界面按下 `Cmd/Ctrl+Shift+K` 随时收集进 Inbox；支持开放的 **JSON Canvas**（`.canvas`）双向互通，也可将整个 Space 连同素材、关系与引用打包为可迁移的 `.knovumspace` 文件。

### 版本锁定引用与离线混合检索

- **每一条结论直达原文** — AI 回答中的每处引用都保留精确源定位：PDF 高亮页码、音视频时间戳或笔记标题，点击即刻跳转核验。
- **派生凭证与变更守卫** — 由所选素材生成的文稿与媒体都会记录完整输入、源文件版本与模型信息；当磁盘上的原始资料发生修改时，Knovum 会在你误引旧数据前标记失效结论。
- **离线混合检索（`Cmd/Ctrl+Shift+F`）** — 一条本地查询同时穿透所有 Space 的 PDF、转写稿、OCR 扫描件、网页剪藏与笔记，结合精确词法（SQLite FTS5）与语义向量（LanceDB + 永久本地的 `Qwen3-Embedding-0.6B`），零字节外发。

### 内置离线媒体与发布工作室

- **语音与音频工作流** — 按住 `Cmd/Ctrl+Shift+Space` 在任意应用内全局调用本地 Whisper 听写；完整支持多说话人分离（`Pyannote` + `Qwen3-ASR`）、`HTDemucs` 人声伴奏分离，以及离线语音工作室（朗读、配音、音色克隆）。
- **图像图层与视频工作台** — 本地 Vision OCR 识别扫描件与截图，端侧完成抠图、深度分层、局部修复与超分放大；视频工作台支持代理剪辑与字幕烧录。
- **发布工作室与浏览器伴侣** — 将可溯源研究一键导出为 DOCX、PDF、PPTX、HTML、Markdown，或配合 Manifest V3 浏览器扩展（[`browser-extension/`](browser-extension/README.md)）直连发布工作流。

### 向本地 Agent 开放，对云端保持封闭

- **内置 Agent 与 ACP 桌面 Agent** — 内置 Python Agent 支持只读研究 Space 与原子化变更集；同时支持通过 **Agent Client Protocol（ACP）** 直接调用本机已安装的桌面 Agent。
- **仅限本机回环的 MCP 网关** — 在 **设置 → 本地访问** 中按需开启 `http://127.0.0.1:47821/mcp`（默认关闭）。支持原生 **OAuth 2.1（PKCE S256）** 弹窗授权，按 Space 精确限定权限（`Read-only`、`Capture` 或 `Read & write`），随时一键撤销。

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

- **渲染层（Vue 3 + TypeScript + Konva）** — 承载空间画布、思维导图、富文本/Markdown 编辑器、右侧原生浏览器与媒体工作台，通过生成的强类型契约与核心通信。
- **Rust 核心层（Tauri 2 + SQLite + LanceDB）** — 统一掌管工作空间状态、全文与向量索引、派生凭证、系统集成以及本机回环 MCP / Local Access 网关。
- **独立本地推理 Worker** — 进程隔离运行语义向量（`Candle`）、音视频语音（`whisper.cpp`、`audio.cpp`、`sherpa-onnx`）与视觉模型（`ONNX Runtime`），在 Apple Silicon 上启用 Metal 加速。
- **内置 Python Agent 运行时** — 负责任务规划、只读知识检索与受校验的原子变更，并与外部 ACP 桌面 Agent 协同工作。

更多模块边界与工程不变量见 [`AGENTS.md`](AGENTS.md)。

## 端侧 AI 与隐私边界

| 能力边界                 | 运行内容                                                                         | 离开本机的数据         |
| ------------------------ | -------------------------------------------------------------------------------- | ---------------------- |
| **始终本地（无需账号）** | 画布、笔记、FTS5 + LanceDB 向量检索、听写、声纹分离、人声分离、TTS、OCR、音视频  | **无**                 |
| **按需接入 AI 服务商**   | OpenAI、Anthropic、Gemini、DeepSeek、Qwen、Ollama、任意 OpenAI 兼容接口或 ACP 等 | 仅发送你主动提交的上下文 |

- **无账号，无 Knovum 云端** — 所有 Space、数据库、检索索引与本地素材均保存在设备本地应用数据目录。
- **凭据强隔离** — API 密钥与本机网关凭据保存在独立的 `secrets.db` 与 `local_gateway.db` 中（Unix 下 `0600` 权限，仅 Rust 核心可读，不进入备份与日志）。
- **模型校验与可控清理** — 本地模型仅在首次使用对应功能时按需下载，严格校验固定 SHA-256 摘要，并可随时在设置中移除。详见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。

<details>
<summary><strong>端侧模型清单与 <code>HF_ENDPOINT</code> 镜像配置</strong></summary>

| 能力             | 模型                                                         | 推理引擎                |
| ---------------- | ------------------------------------------------------------ | ----------------------- |
| 语音转写         | Whisper（默认）/ Qwen3-ASR 1.7B + Silero VAD                 | whisper.cpp / audio.cpp |
| 说话人分离       | Pyannote 3.0 + ERes2Net                                      | sherpa-onnx             |
| 人声 / 伴奏分离  | HTDemucs                                                     | audio.cpp               |
| 语音合成与克隆   | MOSS-TTS-Nano、VoxCPM2、IndexTTS2、Qwen3-TTS、Fun-CosyVoice3 | audio.cpp               |
| 词级时间戳对齐   | Qwen3 Forced Aligner                                         | audio.cpp               |
| 语义检索向量     | Qwen3-Embedding-0.6B                                         | Candle                  |
| 背景移除与抠图   | BiRefNet、BEN2、IS-Net Anime                                 | ONNX Runtime            |
| 图像超分与修复   | Real-ESRGAN、Big LaMa                                        | ONNX Runtime            |
| 智能选区与深度图 | MobileSAM、SAM 2.1 Hiera-Tiny、Depth Anything V2             | ONNX Runtime            |
| 文字识别（OCR）  | PP-OCRv6 small                                               | ONNX Runtime            |

如果网络访问 `huggingface.co` 受限，可配置标准环境变量 `HF_ENDPOINT` 使用镜像源（如 `https://hf-mirror.com`）后重启 Knovum：

```bash
# macOS / Linux（写入 ~/.zshrc 或 ~/.bashrc）
export HF_ENDPOINT="https://hf-mirror.com"

# Windows（命令提示符）
setx HF_ENDPOINT "https://hf-mirror.com"
```

</details>

## 从源码构建

需要 **Node.js 22.13+**（启用 Corepack）、`rust-toolchain.toml` 指定的 Rust 工具链以及 **uv**。本地开发时会自动拉取预编译的 `knovum-inference-runtime`，无需手工配置 CMake / LLVM / Protobuf（仅在自行编译原生推理后端时需要，详见 [CONTRIBUTING.md](CONTRIBUTING.md)）。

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
| `pnpm check`                   | 运行 Web、Rust 与 Python 全量质量门禁                                  |
| `pnpm check:web`               | 运行类型检查、oxlint、dependency-cruiser、Vitest、knip、jscpd 与 oxfmt |
| `pnpm check:rust`              | 运行 `cargo fmt`、`clippy -D warnings` 与 Rust 工作空间测试            |
| `pnpm check:python`            | 运行内置 Agent 的 `ruff`、严格 `mypy` 与 `pytest`                      |
| `pnpm check:docs`              | 校验仓库文档路径与结构完整性                                           |
| `pnpm build:browser-extension` | 构建 Manifest V3 发布工作室浏览器伴侣扩展                              |
| `pnpm package`                 | 打包当前平台的正式桌面安装包                                           |

**文档与社区治理：** [参与贡献](CONTRIBUTING.md) · [架构规范（`AGENTS.md`）](AGENTS.md) · [支持与排障](SUPPORT.md) · [隐私说明](PRIVACY.md) · [安全策略](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md)

## 开源协议与 Star 趋势

本项目基于 [MIT License](LICENSE) 开源，第三方依赖组件遵循各自原有协议。

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="madebyzan/knovum Star 趋势图" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>

<p align="center"><em>掌控你的知识库，证明每一个想法。</em></p>
