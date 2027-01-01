<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>空间化思考，每一条结论皆可溯源。</strong></p>

  <p>
    面向视觉思考与可验证研究的本地优先桌面 AI 工作空间。
    <br />
    在无限画布上串联资料，点击 AI 引用直达 PDF 原文页或音频秒级位置，
    <br />
    源文件改动时自动预警——无需账号即可离线使用。
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="最新版本下载" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub Stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT 开源协议" /></a>
  </p>

  <p>
    <a href="#下载安装"><strong>下载安装</strong></a> ·
    <a href="#为什么是-knovum">为什么是 Knovum</a> ·
    <a href="#核心工作流">核心工作流</a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#隐私与本地优先边界">隐私边界</a> ·
    <a href="#常见问题">常见问题</a> ·
    <a href="#从源码构建">源码构建</a> ·
    <a href="https://knovum.app">官网</a> ·
    <a href="README.md">English</a>
  </p>
</div>

<p align="center">
  <img src="static/readme/screenshot.png" width="100%" alt="Knovum 桌面工作空间截图：无限画布上串联原始资料、论点、证据与产出文稿，右侧展示带原文定位引用的 AI 回答。" />
</p>

<p align="center">
  <a href="https://github.com/madebyzan/knovum/releases/latest"><strong>下载 macOS 与 Windows 安装包</strong></a>
  &nbsp;·&nbsp;
  <a href="#下载安装">查看平台要求</a>
</p>

```bash
# macOS（Homebrew）
brew tap madebyzan/knovum && brew install --cask knovum
```

## 为什么是 Knovum

今天做深度研究与创作，往往被迫在互不连通的工具间来回切换：云端 AI 笔记本总结很快，却把资料锁在账号背后，源文件一改引用就静默失效；Markdown 笔记库保住了本地文件，却把思考困在线性文本里，没有空间画布也没有原生媒体工具；云端白板给了空间自由，却把你的笔记锁死在私有 SaaS 画板里。

Knovum 将**空间化思考**、**版本锁定引用**、**端侧媒体工具**与**开放的本地 Agent 协议**放进一个运行在你自己设备上的原生桌面工作空间。

| 核心能力   | **Knovum（本地优先）**                           | 云端 AI 笔记本       | 纯 Markdown 库   | 云端白板           |
| ---------- | ------------------------------------------------ | -------------------- | ---------------- | ------------------ |
| 存储与离线 | 本地数据库与磁盘文件；支持离线                   | 账号绑定云端         | 本地文件；可离线 | 仅云端 SaaS        |
| 空间思考   | 无限画布、思维导图与右侧原生浏览器               | 线性对话与侧栏       | 线性文件 / 图谱  | 私有空间画板       |
| 可验证引用 | PDF/音频秒级跳转；磁盘变更自动提醒               | 仅云端；无本地比对   | 仅手动双链       | 无                 |
| 端侧媒体   | 离线转写、配音、人声分轨、修图与 OCR             | 仅云端转写           | 依赖外部插件     | 无                 |
| 本地 Agent | 内置 Agent、ACP 客户端与本机回环 MCP OAuth 2.1   | 封闭 Web 界面        | 社区脚本         | 私有云端 API       |

## 核心工作流

### 空间画布、思维导图与内置浏览器

- **同一块画布装下全部资料** — 在一个 Space 中自由编排笔记、Markdown、PDF、Office 文档、网页、音视频、图片、代码与 Space Portal，支持 Section 分区、分组、专注模式与自定义 Scenes 视口书签。
- **文档与思维导图双向切换** — 在富文本块级编辑器中使用双向 `[[WikiLinks]]`、LaTeX 公式、表格与行内引用，随时切换为交互式思维导图并导出 SVG。
- **按需启用结构化知识** — 用 `Claim`、`Evidence`、`Question`、`Decision`、`Concept`、`Experiment` 及语义关系串联推理，提供版本历史、Inbox 归类建议以及无证据论点/过期溯源检查；你可以按工作需要决定结构化程度。
- **右侧独立原生浏览器** — 直接在画布旁浏览实时网页，按 Space 隔离标签页，支持桌面/移动端视图切换、按域名缩放、页内查找、打印与下载跟踪。

### 与源文件版本绑定的可验证引用

- **点击引用，直达原文** — 基于资料生成的 AI 回答会附带可点击引用，直接打开高亮定位的 PDF 页码、音视频时间戳或笔记标题。
- **源文件变更守卫** — 派生文稿与媒体自动保存派生凭证，记录完整输入与源文件版本；当磁盘上的原始资料发生修改时，Knovum 会在你复用旧数据前标记受影响的结论。
- **离线混合检索** — 在单个 Space 或全局资料库内本地按精确词法与语义相关性混合检索，工作区内容零字节离开你的设备。

### 离线音视频与图像工作室

- **Voice to Inbox 与音频工作流** — 全局快捷键按住说话，本地离线听写并静默存入 Inbox；离线完成带说话人标签的转写、词级时间戳对齐以及人声/伴奏分离。
- **语音与视频制作** — 制作多章节有声书（WAV/MP3/M4B，支持发音词典与封面嵌入）、克隆或设计音色、保留原背景音轨的多音轨视频配音，以及字幕烧录视频导出（SRT/WebVTT）。
- **无损修图与本地 OCR** — 裁剪、无损调色、背景抠图、智能选区、局部擦除修复、超分放大、深度估计以及扫描件/截图离线文字识别，全部在本地完成。

### 发布工作室与浏览器伴侣

- **从可溯源研究直达成品输出** — 在发布工作室（Publishing Studio）中从 Space 选取已核验素材生成适配多平台的草稿并实时预览桌面与移动端效果，也可导出为 DOCX、PDF、PPTX、HTML 与 Markdown。
- **Chrome 伴侣扩展（[`browser-extension/`](browser-extension/README.md)）** — 通过本机回环桥接直接剪藏网页、高亮摘录与图片到 Knovum，支持发布表单预填待确认以及创作者数据同步。

### 本地 Agent 与本机回环 MCP

- **内置 Agent 与桌面 Agent（ACP）** — 使用内置 Python Agent 只读检索 Space 并提交受校验的原子变更集，也可通过 Agent Client Protocol（ACP）调用本机已安装的桌面 Agent。
- **仅限本机回环的 MCP 网关** — 在 **设置 → 本地访问** 中按需开启（默认关闭），严格监听 `127.0.0.1:47821/mcp`。兼容客户端通过 OAuth 2.1 唤起原生授权弹窗，由你指定可访问的 Space 与权限档位（`Read-only`、`Read & Capture` 或 `Read & Write`）并随时撤销；`credential` 节点始终保持隐藏。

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

## 下载安装

**[前往 GitHub Releases 下载最新版本](https://github.com/madebyzan/knovum/releases/latest)**

| 平台    | 系统要求                         | 安装包                           |
| ------- | -------------------------------- | -------------------------------- |
| macOS   | macOS 14 及以上（Apple Silicon） | `Knovum_<version>_aarch64.dmg`   |
| macOS   | macOS 14 及以上（Intel）         | `Knovum_<version>_x64.dmg`       |
| Windows | Windows 10 2004 及以上（x64）    | `Knovum_<version>_x64-setup.exe` |

```bash
brew tap madebyzan/knovum
brew install --cask knovum
```

> 桌面端 Linux 完整适配仍在推进中；暂不支持 Windows on ARM。安装后的应用内更新均经过发布签名校验。

**最简单的上手方式：** 新建一个 Space，拖入两三份你正在处理的 PDF、笔记或录音，写下一个想弄清的问题；仅在需要 AI 生成回答时再前往设置连接模型服务商。

## 系统架构

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum 系统架构图：展示 Vue 3 渲染层、Tauri 2 Rust 核心层、独立本地推理 Worker 与内置 Python Agent 运行时。" />
  </picture>
</p>

- **渲染层（`src/`）** — Vue 3、TypeScript、Konva 与 TipTap，通过自动生成的强类型 IPC 契约（`ts-rs` + JSON Schema）与核心通信。
- **Rust 核心层（`src-tauri/`）** — Tauri 2 桌面壳与模块化 Rust Workspace Crates，统一掌管 SQLite（`sqlx` + FTS5）、LanceDB、溯源与派生状态、校验备份以及本机回环 MCP / Local Bridge 网关。
- **独立推理进程（`knovum-inference-worker`）** — 进程隔离的 Rust 推理进程，运行 `Candle`、`whisper.cpp`、`audio.cpp`、`sherpa-onnx` 与 `ONNX Runtime`，在 Apple Silicon 上启用 Metal 加速。
- **内置 Python Agent 运行时（`python/`）** — 隔离打包的 Python 3.11 运行时（`LangGraph` / `deepagents`），并与外部 ACP 桌面 Agent 协同工作。

更多 Crate 边界、架构不变量与目录约定见 [`AGENTS.md`](AGENTS.md)。

## 隐私与本地优先边界

| 运行边界                   | 覆盖能力                                                                    | 网络行为                         |
| -------------------------- | --------------------------------------------------------------------------- | -------------------------------- |
| **核心工作区与端侧 AI**    | Space、SQLite、LanceDB 向量检索、听写、声纹分离、分轨、TTS、OCR、修图与视频 | **完全离线**（无需账号）         |
| **按需启用的云端与服务商** | 你自行配置的 AI 服务商、Ollama/本地接口、ACP Agent 或可选 Knovum 账号功能   | 仅发送你主动触发任务所需的上下文 |

- **凭据强隔离** — 服务商密钥与本机网关 Token 保存在独立的 `secrets.db` 与 `local_gateway.db` 中（Unix 下 `0600` 权限，强制 `journal_mode=DELETE` 避免明文残留于 WAL 边车文件，不进入备份且禁止渲染层常规读取）。
- **SHA-256 模型完整性校验** — 端侧模型仅在首次使用时按需下载，严格校验固定 SHA-256 摘要并落盘校验凭证，可随时在设置中移除。
- **透明的最小化匿名计数** — Knovum 默认每日发送一次匿名 `app_started` 心跳（仅含 `installId`、`appVersion`、`platform`、`locale`，不含任何工作区内容、提示词或文件名），可在设置中关闭。详见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。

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

## 常见问题

<details>
<summary><strong>不注册账号、断网状态下能用吗？</strong></summary>

可以。编辑、画布整理、词法与语义混合检索、Voice to Inbox 听写、音视频转写、OCR、语音合成以及本地修图与视频工具全部在你的设备上离线运行，无需账号。只有你主动调用云端 AI 服务商或启用可选云端功能时才会联网。

</details>

<details>
<summary><strong>能导入我现有的笔记和画布吗？</strong></summary>

可以。直接导入 Markdown、PDF、Office 文档、图片、音频与视频；画布支持开放的 **JSON Canvas**（`.canvas`）导入导出，整个 Space 也可连同素材、关系与引用打包为可迁移的 Space Package。

</details>

<details>
<summary><strong>首次打开时 macOS 或 Windows 弹出安全提示怎么办？</strong></summary>

当前发布包尚未完成 Apple 公证或 Windows Authenticode 代码签名，因此首次启动时系统会要求确认。

- **macOS：** 打开 **系统设置 → 隐私与安全性**，找到 **已阻止“Knovum”以保护你的 Mac**，点击 **仍要打开** 并确认一次。
- **Windows：** 在 SmartScreen 提示框中点击 **更多信息 → 仍要运行**。

<p>
  <img src="static/guides/macos-open-anyway.png" width="420" alt="macOS 隐私与安全性设置中允许打开 Knovum 的操作示意图。" />
</p>

</details>

<details>
<summary><strong>可以接 Ollama 或我自己的 AI 服务商吗？</strong></summary>

可以。支持连接 Ollama、任意 OpenAI 兼容本地接口、主流云端服务商，或通过 ACP 调用本机已安装的桌面 Agent。内置的端侧媒体与检索能力本身不依赖 Ollama。

</details>

<details>
<summary><strong>Knovum 是免费开源的吗？</strong></summary>

是的。Knovum 基于 [MIT License](LICENSE) 开源，你可以按协议条款自由使用、阅读、修改与构建。

</details>

## 从源码构建

在 **macOS** 或 **Windows（x64）** 上需要 **Node.js 22.13+**（启用 Corepack）、`rust-toolchain.toml` 指定的 Rust 工具链以及 **uv**。构建脚本会在 macOS 与 Windows 上自动拉取经 SHA-256 校验的预编译 `knovum-inference-runtime` 与 FFmpeg 二进制（Linux 打包落地前构建脚本会在此阶段直接报错退出）；仅在自行从源码编译本地推理后端时才需要 CMake / LLVM / Protobuf（详见 [CONTRIBUTING.md](CONTRIBUTING.md)）。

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
| `pnpm e2e`                     | 针对 Debug 构建运行 WebdriverIO 端到端测试                             |
| `pnpm build:browser-extension` | 构建 Manifest V3 Chrome 伴侣扩展                                       |
| `pnpm package`                 | 打包当前平台的正式桌面安装包                                           |

**社区治理与文档：** [参与贡献](CONTRIBUTING.md) · [架构规范（`AGENTS.md`）](AGENTS.md) · [支持与排障](SUPPORT.md) · [隐私说明](PRIVACY.md) · [安全策略](SECURITY.md) · [行为准则](CODE_OF_CONDUCT.md)

## 开源协议与 Star 趋势

本项目基于 [MIT License](LICENSE) 开源，第三方依赖组件遵循各自原有协议。

<p align="center">
  <a href="https://star-history.com/#madebyzan/knovum&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date&theme=dark" />
      <img alt="madebyzan/knovum Star 趋势图" src="https://api.star-history.com/svg?repos=madebyzan/knovum&type=Date" />
    </picture>
  </a>
</p>
