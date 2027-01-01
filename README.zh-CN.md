<div align="center">
  <a href="https://knovum.app">
    <img src="public/app-icon.png" width="96" height="96" alt="Knovum" />
  </a>

  <h1>Knovum</h1>

  <p><strong>空间化思考，每一条结论皆可溯源，所有知识归你所有。</strong></p>

  <p>
    一个本地优先的开源原生桌面应用，把<strong>无限空间研究画布</strong>、<strong>版本锁定 AI 引用</strong>、<strong>全套离线音视频与修图 AI 工作室</strong>、<strong>多平台发布流</strong>与<strong>本机回环 MCP 网关</strong>装进同一台设备。
    <br />
    MIT 开源 · 无需账号 · 基于 Rust、Tauri 2 与 Vue 3 构建。
  </p>

  <p>
    <a href="https://github.com/madebyzan/knovum/releases/latest"><img src="https://img.shields.io/github/v/release/madebyzan/knovum?label=download&color=2563eb" alt="最新版本下载" /></a>
    <a href="https://github.com/madebyzan/knovum/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/madebyzan/knovum/quality.yml?branch=main&label=CI" alt="Quality CI" /></a>
    <a href="https://github.com/madebyzan/knovum/stargazers"><img src="https://img.shields.io/github/stars/madebyzan/knovum?style=flat&color=f5b301" alt="GitHub Stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="MIT 开源协议" /></a>
  </p>

  <p>
    <a href="#安装"><strong>10 秒安装</strong></a> ·
    <a href="#为什么越来越多人换到-knovum">为什么是 Knovum</a> ·
    <a href="#从零散素材到可验证发布">核心工作流</a> ·
    <a href="#像原生精密仪器一样构建">系统架构</a> ·
    <a href="#本地优先与隐私边界">隐私边界</a> ·
    <a href="#从源码构建">源码构建</a> ·
    <a href="https://knovum.app">官网</a> ·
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

```bash
# macOS（Homebrew）—— 或前往 GitHub Releases 直接下载 macOS / Windows 安装包
brew tap madebyzan/knovum && brew install --cask knovum
```

## 为什么越来越多人换到 Knovum

今天做深度研究与内容创作，往往要在五个割裂的工具间反复横跳：云端 AI 笔记本把资料锁在账号背后，源文件一改引用就静默失效；纯 Markdown 笔记库困在线性文本里，既画不了空间逻辑也处理不了音视频；云端白板读不了 PDF 也跑不了模型；而付费云端音视频/修图工具按分钟、按次数持续计费。

**Knovum 用一个运行在你自己电脑上的原生开源桌面应用，把整条链路收拢到一处。**

| 你真正需要的能力 | **Knovum（本地优先）**                               | 云端 AI 笔记本             | 纯 Markdown 笔记库     | 云端白板               |
| ---------------- | ---------------------------------------------------- | -------------------------- | ---------------------- | ---------------------- |
| 所有权与离线     | 本地 SQLite、LanceDB 与磁盘素材；完全离线可用        | 账号绑定的云端存储         | 本地文件；支持离线     | 强依赖云端 SaaS        |
| 空间化研究       | 无限 Konva 画布 + 思维导图 + 右侧独立原生浏览器      | 线性对话与资料侧栏         | 线性文件或基础关系图   | 空间画板；私有格式锁定 |
| 可验证 AI 引用   | 锁定源文件版本的 PDF/音视频跳转 + 磁盘变更过期提醒   | 仅云端引用；无本地变更守卫 | 仅支持手动双链         | 无                     |
| 离线媒体 AI      | 本地 Whisper、声纹分离、分轨、配音、TTS、OCR 与修图  | 仅支持云端转写             | 依赖零散第三方插件     | 无                     |
| 本地 Agent 协议  | 内置 Agent + ACP 桌面 Agent + 本机回环 MCP OAuth 2.1 | 封闭 Web 界面              | 社区脚本与文件读写插件 | 私有云端 API           |

## 从零散素材到可验证发布

### 不再被几十个标签页撕裂

- **无限画布、思维导图与知识图谱** — 在同一块 Konva 无限画布上自由编排 PDF、笔记、网页、音视频、图片、代码与 Space Portal；任意文档可双向切换为思维导图（支持导出 SVG），并用类型化对象（`Claim`、`Evidence`、`Question`、`Decision`、`Concept`、`Experiment`）与语义关系串联推理，自动排查无证据论点与过期溯源。
- **右侧独立原生浏览器** — 直接在画布旁浏览实时网页，按 Space 隔离标签页，支持桌面/移动端 UA 切换、按域名缩放、响应式设备预设、页内查找、打印与下载状态跟踪。
- **零摩擦收集与开放互通** — 全局快捷键随时收集文本、链接，或按住说话通过 **Voice to Inbox** 离线转写静默存入 Inbox 并获得归类建议；支持开放 **JSON Canvas**（`.canvas`）互通，也可打包迁移整个 Space。

### 每一条 AI 结论都带“凭据”

- **点开引用，直达原文** — 每一条 AI 回答都精确锚定到 PDF 高亮页码、音视频时间戳或笔记标题，核验无需翻找。
- **源文件变更守卫** — 派生文稿与媒体自动记录 **Derivation Receipts**（完整输入、源文件版本与模型信息）。磁盘上的原始资料一旦修改，Knovum 会在你误引旧数据前主动标出受影响的结论。
- **100% 离线混合检索** — 一次本地查询同时穿透单个 Space 或全局资料库，融合精确词法（`SQLite FTS5`）与语义向量（`LanceDB` + 永久本地 `Qwen3-Embedding-0.6B`），工作区内容零字节外发。

### 内置全套离线媒体 AI 工作室——零云端账单

- **语音与音频流水线** — 离线运行 `Whisper` / `Qwen3-ASR` 转写、`Pyannote 3.0` + `ERes2Net` / `CAM++` 多说话人分离、`Qwen3 Forced Aligner` 词级对齐与 `HTDemucs` 人声/伴奏分轨。
- **有声书与多音轨视频配音** — 制作多章节有声书（WAV/MP3/M4B，支持发音词典与封面嵌入）、音色克隆与设计、保留原背景音轨的多音轨视频配音，以及字幕烧录视频导出（SRT/WebVTT）。
- **无损修图工作台与本地 OCR** — 裁剪调色、背景抠图（`BiRefNet`、`BEN2`、`IS-Net Anime`）、智能选区（`MobileSAM`、`SAM 2.1`）、局部擦除修复（`Big LaMa`）、超分放大（`Real-ESRGAN`）、相对深度估计（`Depth Anything V2`）与本地 `PP-OCRv6` 文字识别。

### 从可溯源研究直达全平台发布

- **多平台发布工作室** — 从 Space 中勾选已核验的原始素材，一键生成适配不同平台的草稿并实时预览桌面与移动端排版，也可导出为 DOCX、PDF、PPTX、HTML 与 Markdown。
- **Chrome 伴侣扩展（[`browser-extension/`](browser-extension/README.md)）** — 基于 Manifest V3，通过本机回环 Local Bridge（`/api/v1`）实现网页/高亮/图片剪藏、发布表单预填分发以及创作者后台数据同步。

### 给你的本地 Agent 接上一个真正的知识大脑（`127.0.0.1`）

- **内置 Agent 与 ACP 桌面 Agent** — 内置 Python Agent 支持只读检索 Space 并提交受校验的原子变更集；同时支持通过 **Agent Client Protocol（ACP）** 直接调用本机已安装的桌面 Agent。
- **本机回环 MCP 网关与原生 OAuth 2.1** — 在 **设置 → 本地访问** 中按需开启（默认关闭），严格监听 `127.0.0.1:47821/mcp`。支持 PKCE S256 与原生弹窗授权，按 Space 精确限定 `Read-only`、`Read & Capture` 或 `Read & Write` 权限并随时撤销；`credential` 节点始终保持隐藏。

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

## 像原生精密仪器一样构建

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/readme/architecture-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="static/readme/architecture-light.png" />
    <img src="static/readme/architecture-light.png" width="100%" alt="Knovum 系统架构图：展示 Vue 3 渲染层、Tauri 2 Rust 核心层、独立本地推理 Worker 与内置 Python Agent 运行时。" />
  </picture>
</p>

- **渲染层（`src/`）** — Vue 3、TypeScript、Konva 与 TipTap，通过自动生成的强类型 IPC 契约（`ts-rs` + JSON Schema）与核心通信。
- **Rust 核心层（`src-tauri/`）** — Tauri 2 桌面壳与模块化 Rust Workspace Crates，掌管 SQLite（`sqlx` + FTS5）、LanceDB、溯源与派生状态、校验备份及本机回环 MCP / Bridge 网关。
- **独立推理进程（`knovum-inference-worker`）** — 进程隔离运行 `Candle`、`whisper.cpp`、`audio.cpp`、`sherpa-onnx` 与 `ONNX Runtime`，在 Apple Silicon 上启用 Metal 加速。
- **内置 Python Agent 运行时（`python/`）** — 隔离打包的 Python 3.11 运行时（`LangGraph` / `deepagents`），并与外部 ACP 桌面 Agent 协同工作。

更多 Crate 边界、架构不变量与目录约定见 [`AGENTS.md`](AGENTS.md)。

## 本地优先与隐私边界

| 运行边界                   | 覆盖能力                                                                    | 网络行为                         |
| -------------------------- | --------------------------------------------------------------------------- | -------------------------------- |
| **核心工作区与端侧 AI**    | Space、SQLite、LanceDB 向量检索、听写、声纹分离、分轨、TTS、OCR、修图与视频 | **完全离线**（无需账号）         |
| **按需启用的云端与服务商** | 你自行配置的 AI 服务商、Ollama/本地接口、ACP Agent 或可选 Knovum 账号功能   | 仅发送你主动触发任务所需的上下文 |

- **凭据强隔离** — 服务商密钥与本机网关 Token 存放在独立的 `secrets.db` 与 `local_gateway.db` 中（Unix 下 `0600` 权限，强制 `journal_mode=DELETE` 避免明文残留于 WAL 边车文件，不进入备份且禁止渲染层常规读取）。
- **SHA-256 权重校验** — 端侧模型按需下载，严格校验固定 SHA-256 摘要并落盘校验凭证，可随时在设置中移除。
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

## 安装

前往 **[GitHub Releases](https://github.com/madebyzan/knovum/releases/latest)** 下载安装包，或使用 Homebrew（`brew tap madebyzan/knovum && brew install --cask knovum`）。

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

## 从源码构建

在 **macOS** 或 **Windows（x64）** 上需要 **Node.js 22.13+**（Corepack）、`rust-toolchain.toml` 指定的 Rust 工具链以及 **uv**。构建脚本会自动拉取经 SHA-256 校验的预编译 `knovum-inference-runtime` 与 FFmpeg 二进制；仅在自行从源码编译本地推理后端时才需要 CMake / LLVM / Protobuf（详见 [CONTRIBUTING.md](CONTRIBUTING.md)）。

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
