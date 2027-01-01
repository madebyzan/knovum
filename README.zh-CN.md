<div align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest">
    <img src="static/readme/banner.png" width="100%" alt="Knovum — 可追溯、可验证的本地优先 AI 知识工作空间" />
  </a>

  <h1>可追溯、可验证的本地优先 AI 知识工作空间</h1>

  <p>
    基于 Rust 与 Tauri 2 的 MIT 开源桌面应用——集无限空间画布、SQLite FTS5 + LanceDB 本地混合检索、结构化知识图谱、原生侧边栏浏览器、端侧语音/视觉运行时与版本锁定的派生凭证（Derivation Receipts）于一体。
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
    <a href="#安装与下载"><strong>安装下载</strong></a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#本地回环-agent-网关">MCP 与 ACP</a> ·
    <a href="#端侧-ai-与隐私边界">隐私边界</a> ·
    <a href="#从源码构建">从源码构建</a> ·
    <a href="README.md">English</a>
  </p>
</div>

<img src="static/readme/screenshot.png" width="100%" alt="Knovum 桌面端界面：无限画布上串联资料、观点、证据与简报，右侧展示带精准溯源引用的 AI 回答。" />

## 安装与下载

**[前往 GitHub Releases 下载最新版本](https://github.com/madebyzan/knovum/releases/latest)** — macOS 也可通过 Homebrew 一键安装：

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

| 平台 | 系统要求 | 支持状态 | 安装包 |
| :--- | :--- | :--- | :--- |
| **macOS** | macOS 14+（Apple Silicon） | 一等支持 | `Knovum_<version>_aarch64.dmg` |
| **macOS** | macOS 14+（Intel） | 一等支持 | `Knovum_<version>_x64.dmg` |
| **Windows** | Windows 10 2004+（x64） | 一等支持 | `Knovum_<version>_x64-setup.exe` |
| **Linux** | 桌面端与原生推理运行时 | 完整适配进行中 | 暂未发布安装包 |

<details>
<summary><strong>首次启动签名提示（macOS Gatekeeper / Windows SmartScreen）</strong></summary>

当前发布包尚未完成 Apple 公证或 Windows Authenticode 签名，首次打开时系统会弹出安全确认；后续应用内更新均会校验发布签名。

macOS 用户请在 **系统设置 → 隐私与安全性** 中找到 **已阻止使用 “Knovum”**，点击 **仍要打开** 并输入管理员密码确认即可。

<img src="static/guides/macos-open-anyway.png" width="420" alt="macOS 隐私与安全性设置中点击仍要打开 Knovum 的操作示意。" />

</details>

## 核心能力

深度研究与创作经常在碎片化工具之间断层：文件散落各处、网页标签堆满浏览器、录音转写躺在外部工具里，而 AI 摘要一旦遇到原文修改，引用就会静默失效。Knovum 将整条工作流收拢进同一个本地优先桌面运行时，数据以开放格式留在本机，每次 AI 回答与派生均附带锁定到原文版本的 **Derivation Receipt**。

- **无限画布与结构化知识图谱**：60fps Konva 空间画布，支持分区、分组、标签、Saved Views、思维导图、双向 `[[WikiLinks]]`、结构化知识对象（**Concept、Question、Claim、Evidence、Experiment、Decision**）、语义关系（`supports`、`contradicts`、`answers`、`depends on`、`supersedes`、`derives from`）、知识体检，以及开放的 **JSON Canvas**（`.canvas`）与 `.knovumspace` 完整迁移。
- **原生侧边栏浏览器与全局采集**：内置右侧边栏原生浏览器（按 Space 隔离标签页、页内查找、站点缩放、下载与一键入画布）；`Cmd/Ctrl+Shift+K` 全局速记；`Cmd/Ctrl+Shift+Space` 本地 Whisper 全局听写；支持 PDF、Office、代码、网页与 B站/YouTube/TikTok/Vimeo 视频导入。
- **本地混合检索与变更感知溯源**：`Cmd/Ctrl+Shift+F` 全局检索，融合 **SQLite FTS5** 与 **LanceDB** 本地向量嵌入（RRF 融合）；引用直达 PDF 原文高亮页码、录音时间戳或笔记标题，上游源文档一旦修改，受影响的引用会自动标记为失效/分离。
- **音视频、离线语音与 Publishing Studio**：富文本/Markdown 编辑与多格式导出（DOCX、PDF、PPTX、HTML、Markdown、TXT），本地 Speech Studio（多角色有声书、发音词典、配音旁白、人声分离、声音克隆与音色设计），绝对时间轴视频工作台，ONNX 视觉与 OCR 工具，以及搭配 Chrome Manifest V3 伴侣扩展（`browser-extension/`）的 Publishing Studio。
- **本地回环 Agent 网关（MCP OAuth 2.1 + ACP）**：内置 Python Agent Sidecar（支持原子化变更集）、兼容外部桌面 ACP Agent，并提供按 Space 细粒度授权的本机回环 MCP 服务（`127.0.0.1:47821`）。

## 系统架构

Knovum 将表现层、Rust 特权核心、零密钥计算子进程与本地持久化严格拆分为无环分层：

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum 系统架构图：展示表现层、Rust 核心运行时、隔离端侧子进程、本地持久化与外部信任边界。" />
  </picture>
</div>

- **表现层（`src/`）**：Vue 3、TypeScript、Konva、TipTap、Markmap 与 Tailwind CSS v4（内置多语言 UI，见 `src/locales/README.md`），仅通过自动生成的强类型契约与 Rust 通信。
- **核心运行时（`src-tauri/`）**：知识图谱引擎、AI 编排与审批策略、Typst/FFmpeg 文档与媒体运行时、以及本地回环 MCP/HTTP 网关。
- **隔离计算子进程（零密钥权限）**：独立 `inference-worker`（Candle、ONNX Runtime、`whisper.cpp`、`audio.cpp`）与内置 Python `knovum-agent` Sidecar（`python/README.md`）。
- **本地持久化层**：SQLite（`sqlx` + FTS5）作为单一事实来源，搭配 LanceDB 本地向量索引与 `0600` 隔离凭证库。

仓库机械架构约束见 [AGENTS.md](AGENTS.md)、`.dependency-cruiser.cjs`、`src/styles/tokens.css`、`src-tauri/src/architecture_tests.rs` 与 `python/tests/test_architecture.py`。

## 本地回环 Agent 网关

在 **设置 → 本地访问** 开启本机回环 MCP 服务（`http://127.0.0.1:47821/mcp`）。支持 MCP OAuth 2.1（RFC 9728 / RFC 8414 自动发现、动态注册、PKCE S256）的客户端只需填入 URL——发起连接时 Knovum 会自动弹出原生授权框，由你选择 `Read-only`、`Capture` 或 `Read & write` 并限定允许访问的 Space：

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
<summary><strong>静态 Bearer Token 配置（适用于暂不支持 OAuth 2.1 的客户端）</strong></summary>

在 **设置 → 本地访问** 中签发一枚单次展示的作用域令牌：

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

## 端侧 AI 与隐私边界

画布编辑、混合检索、语音转写、OCR、离线语音合成与视觉工具均**无需任何 AI 账号**即可离线运行。模型权重按需下载并校验固定 SHA-256 摘要，可随时在设置中清理。

| 能力域 | 本地运行时 | 执行边界 |
| :--- | :--- | :--- |
| 语义检索向量嵌入 | Candle + LanceDB | 永久仅本地运行（绝不上传云端） |
| 语音转写、对齐与人声分离 | `whisper.cpp` / `audio.cpp` / `sherpa-onnx` | 端侧本地执行 |
| 语音合成、克隆与音色设计 | `audio.cpp` | 端侧本地执行 |
| 图像编辑与文档 OCR | ONNX Runtime | 端侧本地执行 |
| 问答、综合分析与 Agent 推理 | BYOK / Ollama / OpenAI 兼容接口 / ACP | 由你指定的本地端点或云端模型 |

问答与生成支持接入 Ollama、任意 OpenAI 兼容接口、你的自有 API Key（OpenAI、Anthropic、Google Gemini、DeepSeek、Qwen、智谱、Moonshot、OpenRouter 等），或直接交给本机已安装的 ACP 桌面 Agent。

<details>
<summary><strong>展开查看端侧模型清单与国内 <code>HF_ENDPOINT</code> 镜像配置</strong></summary>

| 能力 | 模型 | 运行时 |
| :--- | :--- | :--- |
| 语音转写 | Whisper（默认）/ Qwen3-ASR 1.7B + Silero VAD | `whisper.cpp` / `audio.cpp` |
| 说话人分离 | Pyannote 3.0 + ERes2Net | `sherpa-onnx` |
| 人声 / 伴奏分离 | HTDemucs | `audio.cpp` |
| 语音合成、声音克隆与音色设计 | MOSS-TTS-Nano、VoxCPM2、IndexTTS2、Qwen3-TTS、Fun-CosyVoice3 | `audio.cpp` |
| 词级字幕对齐 | Qwen3 Forced Aligner | `audio.cpp` |
| 语义检索向量嵌入 | Qwen3-Embedding-0.6B | Candle + LanceDB |
| 背景移除 | BiRefNet、BEN2、IS-Net Anime | ONNX Runtime |
| 图像超分辨率 | Real-ESRGAN | ONNX Runtime |
| 图像修复 / 消除 | Big LaMa | ONNX Runtime |
| 智能选区 | MobileSAM、SAM 2.1 Hiera-Tiny | ONNX Runtime |
| 相对深度估计 | Depth Anything V2 | ONNX Runtime |
| 文字识别（扫描件与截图） | PP-OCRv6 small | ONNX Runtime |

向量嵌入与语音转写在 Apple Silicon 上默认启用 Metal 加速。如网络访问 `huggingface.co` 受限，在启动 Knovum 前配置 `HF_ENDPOINT="https://hf-mirror.com"`（下载文件依然校验固定 SHA-256）：

- **macOS**：`echo 'export HF_ENDPOINT="https://hf-mirror.com"' >> ~/.zshrc && source ~/.zshrc`
- **Windows**：`setx HF_ENDPOINT "https://hf-mirror.com"`（或 **Win + R → `sysdm.cpl` → 高级 → 环境变量**）

</details>

- **本地数据主权**：Space、数据库、向量索引与备份均保存在本机（macOS：`~/Library/Application Support/com.zand.knovum`；Windows：`%APPDATA%\com.zand.knovum`）。
- **隔离凭证库**：API Key 与本地网关凭证保存在独立的 `secrets.db` / `local_gateway.db` 中（macOS `0600` 权限），排除在备份之外，仅由 Rust 核心读取，绝不暴露给日志、前端状态、Python Sidecar 或外部 MCP 客户端。
- **零内容遥测**：仅在调用云端模型时发送当前任务所需上下文；可选云端端点默认关闭。完整隐私说明及极简匿名每日安装计数见 [PRIVACY.md](PRIVACY.md)。

## 从源码构建

支持的 macOS 与 Windows 平台会自动拉取经 SHA-256 校验的预编译 `knovum-inference-runtime`，日常开发无需本地编译 C++ 推理依赖。

```bash
git clone https://github.com/madebyzan/knovum.git
cd knovum
corepack enable
pnpm install --frozen-lockfile
pnpm desktop:dev
```

| 命令 | 用途 |
| :--- | :--- |
| `pnpm desktop:dev` | 准备 Agent 环境并启动桌面端开发模式 |
| `node scripts/checks/run.mjs fast --changed` | 开发迭代期间的快速增量校验 |
| `pnpm check` | 完整质量门禁（Web、Rust、Python 与文档完整性） |
| `pnpm check:docs` | 校验 Markdown 链接、源码路径与废弃术语 |
| `pnpm package` | 构建当前平台的桌面端安装包 |

前置环境与协作规范见 [CONTRIBUTING.md](CONTRIBUTING.md)，构建脚本与 Windows `MAX_PATH` 说明见 [scripts/README.md](scripts/README.md)，安全漏洞私密披露见 [SECURITY.md](SECURITY.md)，常见问题见 [SUPPORT.md](SUPPORT.md)，社区行为准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 开源协议与 Star 趋势

基于 [MIT License](LICENSE) 开源，第三方依赖保留各自原始许可协议。

<a href="https://star-history.com/#madebyzan/knovum&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
    <img alt="Star history for madebyzan/knovum" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
  </picture>
</a>
