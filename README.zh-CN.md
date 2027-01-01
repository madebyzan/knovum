<div align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest">
    <img src="static/readme/banner.png" width="100%" alt="Knovum — 可追溯、可验证的本地优先 AI 知识工作空间" />
  </a>

  <h1>可追溯、可验证的本地优先 AI 知识工作空间</h1>

  <p>
    在一个 MIT 开源桌面应用中，用无限画布连接笔记、PDF、网页与音视频——提供版本锁定的引用溯源、变更感知的派生凭证（Derivation Receipts）、端侧语音/视觉运行时与本地回环 MCP OAuth 2.1 网关。
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="Latest release" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://github.com/madebyzan/knovum/actions/workflows/quality.yml/badge.svg" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub stars" /></a>
    <img src="https://img.shields.io/badge/macOS%20%7C%20Windows-native-111111" alt="支持 macOS 与 Windows 原生客户端" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="License: MIT" /></a>
  </p>

  <p>
    <a href="https://knovum.app"><strong>官网</strong></a> ·
    <a href="https://github.com/madebyzan/knovum/releases/latest"><strong>下载客户端</strong></a> ·
    <a href="#工作流与核心能力">核心能力</a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#本地优先与隐私边界">隐私边界</a> ·
    <a href="#从源码构建">从源码构建</a> ·
    <a href="README.md">English</a>
  </p>
</div>

## 为什么做 Knovum

深度研究与创作经常在碎片化工具之间断层：PDF 与笔记散落各处、网页标签堆满浏览器、录音转写躺在外部工具里，而 AI 生成的摘要一旦遇到原文修改，引用就会悄无声息地失效。

Knovum 将**无限画布、本地混合检索、结构化知识图谱、内置侧边栏原生浏览器、音视频与发布工作室、以及本地/BYOK AI Agent** 统一进同一个基于 Rust 与 Tauri 2 的开源桌面运行时。你的知识库以开放格式完全保存在本机磁盘上，每一次 AI 回答与内容派生都附带锁定到原文版本的 **Derivation Receipt（派生凭证）**。

<img src="static/readme/screenshot.png" width="100%" alt="Knovum 桌面端界面：无限画布上串联资料、观点、证据与简报，右侧展示带精准溯源引用的 AI 回答。" />

## 工作流与核心能力

<div align="center">
  <img src="static/readme/source-to-work.png" width="100%" alt="从分散资料到结构化知识与可追溯产出的完整工作流。" />
  <sub>从零散资料到互联知识，再到可逐条核验的成品产出。</sub>
</div>

### 边浏览边采集，零切换进入画布

- **独立右侧边栏原生浏览器**：在 Space 内直接打开网页调研，支持按 Space 隔离标签页、页内查找、站点缩放与文件下载，随时将摘录与来源 URL 收入当前画布。
- **全局速记与端侧语音听写**：任意场景按 `Cmd/Ctrl+Shift+K` 唤起 Quick Capture 速记；按住 `Cmd/Ctrl+Shift+Space` 本地 Whisper 听写并直接输入当前前台应用。
- **全格式资料导入**：支持笔记、Markdown、PDF、Office 文档、代码、图片、音视频以及网页与 B站/YouTube/TikTok/Vimeo 视频链接；音视频可在本地完成带时间戳与说话人分离的转写。

### 无限画布、思维导图与结构化知识图谱

- **流畅 2D 空间画布**：在 60fps 的[无限空间画布](https://knovum.app/spatial-canvas)上通过分区、分组、标签、大纲与 Saved Views 组织资料，配合系统 **Inbox** 承接未整理内容。
- **按需结构化**：内置知识对象类型（**Concept、Question、Claim、Evidence、Experiment、Decision**）并支持自定义类型，通过语义关系（`supports`、`contradicts`、`answers`、`depends on`、`supersedes`、`derives from`）与双向 `[[WikiLinks]]` 串联脉络。
- **思维导图与知识体检**：一键切换思维导图视图；通过知识检查自动发现缺乏证据支撑的论点、存在争议的结论以及上游资料已变更的笔记。
- **开放格式零锁定**：原生支持开放的 **JSON Canvas**（`.canvas`）导入导出，也可将完整 Space（含资源、关系、派生记录与引用）打包为 `.knovumspace` 随身迁移。

### 本地混合检索与变更感知的引用溯源

- **端侧混合检索引擎**：按 `Cmd/Ctrl+Shift+F` 在单个 Space 或全局知识库中执行 **SQLite FTS5** 全文检索 + **LanceDB** 本地向量检索（RRF 融合）。
- **精确到位置的引用**：[可验证 AI 回答](https://knovum.app/verifiable-ai)中的每一条引用都直达 PDF 原文页码（自动高亮段落）、录音时间戳或笔记标题。
- **变更感知的 Derivation Receipts**：引用与派生内容严格绑定到来源版本。一旦源文档被修改，受影响的引用会自动标记为失效/分离，而不是静默指向错位内容。

### 创作、离线语音与 Publishing Studio

- **富文本与多格式导出**：支持富文本与 Markdown 编辑、表格、内联引用，可导出为 DOCX、PDF、PPTX、HTML、Markdown 与 TXT。
- **[Speech Studio 与离线语音](https://knovum.app/offline-voice)**：完全在本地完成多角色有声书与发音词典、配音旁白、人声/伴奏分离、声音克隆与音色设计。
- **视频工作台与端侧视觉工具**：支持绝对时间轴剪辑与字幕烧录，内置端侧抠图、超分、修复、智能选区、深度估计与 OCR。
- **Publishing Studio 与 Chrome 伴侣扩展**：直接将画布内容编排为多平台发布稿，配合 `browser-extension/` Manifest V3 伴侣扩展通过本地 HTTP 桥接完成多渠道发布。

## 本地回环 Agent 网关（MCP OAuth 2.1 + ACP）

Knovum 内置运行在独立 Python Sidecar 中的 **Builtin Agent**，支持任务规划、只读检索与原子化变更集；同时支持通过 **Agent Client Protocol（ACP）** 直接调度本机已安装的桌面 Agent。

如需让外部桌面 Agent 访问你的知识库，在 **设置 → 本地访问** 中开启仅监听本机回环地址的 [MCP 服务](https://knovum.app/mcp)（`http://127.0.0.1:47821/mcp`）：

- **交互式 OAuth 2.1 授权（推荐）**：支持 MCP OAuth（RFC 9728 / RFC 8414 自动发现、动态客户端注册与 PKCE S256）的客户端只需填写 URL，无需手动复制 Token。登录时 Knovum 会弹出原生授权框，由你指定权限级别（`Read-only`、`Capture` 或 `Read & write`）及可访问的 Space 范围。

```json
{
  "mcpServers": {
    "knovum": {
      "url": "http://127.0.0.1:47821/mcp"
    }
  }
}
```

- **静态 Bearer Token**：仅支持静态请求头的客户端可在 **设置 → 本地访问** 中签发单次展示的作用域令牌：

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

## 端侧 AI 与 BYOK 边界

画布编辑、混合检索、语音转写、OCR、语音合成与图像工具均**无需任何 AI 账号**即可在本地运行。模型权重按需下载并校验固定 SHA-256 摘要，可随时在设置中清理。

| 能力域                      | 本地运行时                                  | 执行边界                       |
| :-------------------------- | :------------------------------------------ | :----------------------------- |
| 语义检索向量嵌入            | Candle + LanceDB                            | 永久仅本地运行（绝不上传云端） |
| 语音转写、对齐与人声分离    | `whisper.cpp` / `audio.cpp` / `sherpa-onnx` | 端侧本地执行                   |
| 语音合成、克隆与音色设计    | `audio.cpp`                                 | 端侧本地执行                   |
| 图像编辑与文档 OCR          | ONNX Runtime                                | 端侧本地执行                   |
| 问答、综合分析与 Agent 推理 | BYOK / Ollama / OpenAI 兼容接口 / ACP       | 由你指定的本地端点或云端模型   |

<details>
<summary><strong>展开查看完整可下载端侧模型与运行时清单</strong></summary>

| 能力                         | 模型                                                         | 运行时                      |
| :--------------------------- | :----------------------------------------------------------- | :-------------------------- |
| 语音转写                     | Whisper（默认）/ Qwen3-ASR 1.7B + Silero VAD                 | `whisper.cpp` / `audio.cpp` |
| 说话人分离                   | Pyannote 3.0 + ERes2Net                                      | `sherpa-onnx`               |
| 人声 / 伴奏分离              | HTDemucs                                                     | `audio.cpp`                 |
| 语音合成、声音克隆与音色设计 | MOSS-TTS-Nano、VoxCPM2、IndexTTS2、Qwen3-TTS、Fun-CosyVoice3 | `audio.cpp`                 |
| 词级字幕对齐                 | Qwen3 Forced Aligner                                         | `audio.cpp`                 |
| 语义检索向量嵌入             | Qwen3-Embedding-0.6B                                         | Candle + LanceDB            |
| 背景移除                     | BiRefNet、BEN2、IS-Net Anime                                 | ONNX Runtime                |
| 图像超分辨率                 | Real-ESRGAN                                                  | ONNX Runtime                |
| 图像修复 / 消除              | Big LaMa                                                     | ONNX Runtime                |
| 智能选区                     | MobileSAM、SAM 2.1 Hiera-Tiny                                | ONNX Runtime                |
| 相对深度估计                 | Depth Anything V2                                            | ONNX Runtime                |
| 文字识别（扫描件与截图）     | PP-OCRv6 small                                               | ONNX Runtime                |

向量嵌入与语音转写在 Apple Silicon 上默认启用 Metal 加速；以上能力均无需额外安装 Ollama 或外部模型服务。

</details>

**支持的模型服务（BYOK 与本地端点）**：OpenAI · Anthropic · Google Gemini · DeepSeek · Qwen · 智谱（Zhipu）· Moonshot · 豆包（Doubao）· MiniMax · 阶跃星辰（StepFun）· 硅基流动（SiliconFlow）· Mistral · Groq · Grok · Together · OpenRouter · 可灵（Kling）· Ollama · 任意 OpenAI 兼容接口。

## 本地优先与隐私边界

你的所有知识库文件、SQLite 数据库、LanceDB 向量索引与本地备份均直接存储在你的设备上（macOS：`~/Library/Application Support/com.zand.knovum`；Windows：`%APPDATA%\com.zand.knovum`）。

- **隔离凭证库**：API Key 与本地网关凭证保存在独立的 `secrets.db` 与 `local_gateway.db` 中（macOS 下采用 `0600` 仅当前用户可读权限），自动排除在备份之外，仅由 Rust 核心进程读取，绝不暴露给日志、前端状态、Python Agent Sidecar 或外部 MCP 客户端。
- **清晰的出网边界**：仅当你主动调用云端模型时，才会将当前任务所需的上下文发送给你选择的模型提供商；可选云端能力默认关闭。
- **透明的隐私说明**：Knovum 不采集任何内容或使用行为遥测；本地目录、卸载清理与极简匿名每日安装计数的完整说明见 [PRIVACY.md](PRIVACY.md)。

## 系统架构

Knovum 将界面交互、Rust 特权核心、隔离计算子进程与本地持久化严格拆分为无环分层：

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum 系统架构图：展示表现层、Rust 核心运行时、隔离端侧子进程、本地持久化与外部信任边界。" />
  </picture>
</div>

- **表现层（WebView）**：Vue 3、TypeScript、Konva、TipTap、Markmap 与 Tailwind CSS v4（内置多语言界面，见 `src/locales/README.md`），仅通过自动生成的强类型契约与 Rust 通信。
- **核心运行时（Rust / Tauri 2）**：知识图谱引擎、AI 编排与审批策略、Typst/FFmpeg 文档与媒体运行时、以及本地回环 MCP/HTTP 网关（`127.0.0.1:47821`）。
- **端侧计算子进程（零密钥权限）**：独立 `inference-worker`（Candle、ONNX Runtime、`whisper.cpp`、`audio.cpp`）与内置 Python `knovum-agent` Sidecar。
- **本地持久化层**：SQLite（`sqlx` + FTS5）作为单一事实来源，搭配 LanceDB 本地向量索引与隔离凭证库。

仓库架构约束与机械校验规则详见 [AGENTS.md](AGENTS.md)、`.dependency-cruiser.cjs`、`src/styles/tokens.css` 与 `src-tauri/src/architecture_tests.rs`。

## 下载与平台支持

| 平台        | 系统要求                   | 支持状态       | 安装包                           |
| :---------- | :------------------------- | :------------- | :------------------------------- |
| **macOS**   | macOS 14+（Apple Silicon） | 一等支持       | `Knovum_<version>_aarch64.dmg`   |
| **macOS**   | macOS 14+（Intel）         | 一等支持       | `Knovum_<version>_x64.dmg`       |
| **Windows** | Windows 10 2004+（x64）    | 一等支持       | `Knovum_<version>_x64-setup.exe` |
| **Linux**   | 桌面端与原生推理运行时     | 完整适配进行中 | 暂未发布安装包                   |

**[前往 GitHub Releases 下载最新版本](https://github.com/madebyzan/knovum/releases/latest)** — macOS 也可通过 Homebrew 安装：

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

<details>
<summary><strong>首次启动签名提示（macOS Gatekeeper / Windows SmartScreen）</strong></summary>

当前发布包尚未完成 Apple 公证或 Windows Authenticode 签名，首次打开时系统会弹出安全确认；后续应用内更新均会校验发布签名。

macOS 用户请在 **系统设置 → 隐私与安全性** 中找到 **已阻止使用 “Knovum”**，点击 **仍要打开** 并输入管理员密码确认即可。

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS 隐私与安全性设置中点击仍要打开 Knovum 的操作示意。" />

</details>

## 从源码构建

在支持的 macOS 与 Windows 平台上，构建流程会自动拉取经 SHA-256 校验的预编译 `knovum-inference-runtime`，日常开发无需在本地从头编译 C++ 推理依赖。

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| 命令                                         | 用途                                           |
| :------------------------------------------- | :--------------------------------------------- |
| `pnpm desktop:dev`                           | 准备 Agent 环境并启动桌面端开发模式            |
| `node scripts/checks/run.mjs fast --changed` | 开发迭代期间的快速增量校验                     |
| `pnpm check`                                 | 完整质量门禁：前端、Rust、Python 与文档完整性  |
| `pnpm check:docs`                            | 校验 Markdown 相对链接、源码路径引用与废弃术语 |
| `pnpm package`                               | 构建当前平台的桌面端安装包                     |

环境前置要求（Node.js 22.13+、`rust-toolchain.toml`、`uv` 与可选原生推理编译工具）见 [CONTRIBUTING.md](CONTRIBUTING.md)，构建脚本、打包模块与 Windows `MAX_PATH` 说明见 [scripts/README.md](scripts/README.md)。

## 常见问题

<details>
<summary><strong>Knovum 与云端 AI 笔记本、纯文件双链工具或独立白板有什么不同？</strong></summary>

云端 AI 笔记本通常将数据托管在厂商服务器且缺乏空间组织能力；纯文件双链工具与独立白板则往往需要拼装大量插件才能勉强覆盖转写、混合检索、网页调研与溯源。Knovum 将无限画布、本地混合检索、结构化知识图谱、端侧音视频/视觉运行时与版本锁定的 Derivation Receipts 统一在同一个 MIT 开源桌面运行时中。

</details>

<details>
<summary><strong>完全离线时可以使用吗？</strong></summary>

可以。只要下载过所需的端侧模型，画布编辑、空间整理、SQLite FTS5 + LanceDB 混合检索、语音转写、说话人分离、OCR、离线语音合成与图像工具均完全离线运行；只有你主动发送给云端大模型的请求才需要联网。

</details>

<details>
<summary><strong>支持连接 Ollama 或自建本地大模型吗？</strong></summary>

支持。你可以在设置中接入 Ollama 或任意 OpenAI 兼容端点用于问答、综合分析与 Builtin Agent；端侧语音、向量嵌入、视觉与 OCR 能力则直接内置，无需额外启动 Ollama。

</details>

<details>
<summary><strong>国内网络下载端侧模型超时怎么办？</strong></summary>

配置标准的 `HF_ENDPOINT` 环境变量指向镜像站（例如 `https://hf-mirror.com`）后重启 Knovum 即可，所有下载文件依然会严格校验固定的 SHA-256 摘要：

- **macOS**：在 `~/.zshrc` 中添加 `export HF_ENDPOINT="https://hf-mirror.com"`，执行 `source ~/.zshrc` 后重启 Knovum。
- **Windows**：在命令提示符执行 `setx HF_ENDPOINT "https://hf-mirror.com"`（或通过 **Win + R → `sysdm.cpl` → 高级 → 环境变量** 添加）后重启 Knovum。

</details>

<details>
<summary><strong>可以导入导出已有的笔记和画布吗？</strong></summary>

支持直接导入 Markdown、PDF、Office 文档、代码与音视频文件；支持通过开放的 **JSON Canvas**（`.canvas`）格式与其他工具互通画布；也支持将整个 Space 打包为 `.knovumspace` 归档迁移。

</details>

## 参与贡献与开源协议

欢迎提交 Bug 报告、聚焦的功能建议、多语言翻译（`src/locales/README.md`）以及文档改进。提交 PR 前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)、[AGENTS.md](AGENTS.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。安全漏洞请严格按 [SECURITY.md](SECURITY.md) 私下披露；使用问题与排查详见 [SUPPORT.md](SUPPORT.md)。

Knovum 基于 [MIT License](LICENSE) 开源，第三方依赖各自保留其原始许可协议。

## Star 趋势

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
