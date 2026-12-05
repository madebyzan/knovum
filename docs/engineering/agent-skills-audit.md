# Agent Skills 深度质量审计与价值评估报告

- **审计目标**：`madebyzan/knovum` 分支 `feat/agent-skills`（HEAD `8a8c8a78061bb464132d3760cf48375202e95fde`）下的 `.agents/skills/`
- **审计范围**：7 个 Skill、13 个可执行脚本、8 个测试文件、10 份 Reference 文档、6 份配置样例及 `.agents/skills/README.md`
- **审计方式**：逐文件静态代码审查 + 原始仓库代码/门禁回溯 + 跨项目迁移与 Agent 触发压力推演
- **验证边界声明**：本审查环境仅接入 GitHub MCP（无本地 Shell 运行时），因此**所有脚本测试（`node --test`）与宿主仓库门禁（`pnpm check:web`）的真实运行时结果均标注为「未在本地执行，待实测确认」**；下文所有缺陷结论均基于逐行代码逻辑、正则/词法边界与配置交互的确定性静态证据。

---

## 一、总体结论

1. **当前 Skills 是否已具备直接投入生产的实际使用价值？**
   **尚未达标。** 当前版本属于结构工整、文档规范的「初版原型（v0.1）」，但全套 13 个脚本从未在真实运行环境中执行过，静态逐行审计即发现 **7 处 Critical/High 级真实代码缺陷与逻辑矛盾**（含工作区变更盲区、历史迁移规则自相矛盾、Tauri 2 默认配置误报、Rust 原始字符串破坏大括号配对、TOML 解析截断、测试字符串误报等）。
2. **是否达到了通用、可移植、可复用的目标？**
   **仅达到“表面去专词”，未达到“实质可移植”。** 虽然目录中成功清除了 `knovum` 字样，但多个号称「Layer 1 通用」的脚本将 Knovum 高度严格的内部风格写成了默认硬报错（如默认封禁 `Card.vue`/`List.vue`/`utils/`/`composables/`/`domain/`/`index.ts`、默认封禁 Rust 2018 官方惯例 `foo.rs + foo/`、默认封禁 PR 中运行 `pnpm audit`、默认封禁 `tauri-plugin-updater`/`notification`、默认硬编码 `shipped({prev})` 与多文件嵌套目录 `vue-i18n` 结构）。直接迁入普通 React/Next.js、Vue/Nuxt、Rust 或 Go/Python 仓库会产生大量误报或直接不可用。
3. **是否值得作为长期工程资产维护？**
   **分化严重，不能整包保留。** 其中 **3 个技术栈专项能力**（`tauri-desktop-hardening`、`sqlite-migration-guard`、`i18n-catalog-governance`）与 **1 个通用防漂移能力**（重构去偏见后的 `architecture-guardrails`）具备真实增量价值；其余 3 个存在明显的 **Skill Inflation（技能膨胀）**、**Documentation Disguise（文档伪装）** 或 **Over-engineering（过度工程化）**，不值得独立维护。
4. **当前架构是否合理？**
   **偏臃肿且边界失衡。** 7 个 Skill 中存在“为单脚本建独立 Skill”（`docs-integrity-guard`）、“用弱脚本包装常识/文档”（`ci-quality-pipeline`、`dependency-supply-chain`）以及“把跨领域测试选择器审计硬塞进 i18n 词库 Skill”（`audit-test-selectors.mjs` 触发盲区）三类结构问题。建议收敛为 **4 个高信号、低误报、职责正交的 Skill**。
5. **是否存在“为了有而有”的 Skill？**
   **存在。** `ci-quality-pipeline`（核心价值仅为两篇参考文档，附带一个玩具级 JSON 任务运行器和弱于 `actionlint` 的正则检查）与 `dependency-supply-chain`（离开手工维护的策略 JSON 几乎空转，TOML 解析脆弱）属于典型的“文档包装 + 伪自动化”。
6. **距离成熟可复用 Skill 体系的核心差距**：
   (a) 零实测验证与宿主仓库 CI 兼容性未闭环（`.oxlintrc.json`/`.oxfmtrc.json`/`knip.json` 与自身 250 行预算冲突）；
   (b) 默认规则过度强硬（缺少「安全最小默认集 + 显式 Opt-in 严格预设」分层）；
   (c) 关键脚本仍用脆弱正则处理 Rust/SQL/TOML/YAML 语法边界；
   (d) 部分 Skill 相对原生 Agent 的增量价值不足以抵消上下文与维护成本。

---

## 二、全量 Skill 审计清单与压力测试对照

### 2.1 七大 Skill 综合评估表

| Skill | 核心价值 | 通用性 | 独立性 | 脚本化 | 指令质量 | 维护性 | 最终建议 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`tauri-desktop-hardening`** | **极高**：沉淀了 WebView2 同步窗口死锁、能力清单同步、`secrets.db` DELETE/0600、MSVC 260 路径与 `/DELAYLOAD` 等原生 Agent 极易踩坑的一线经验 | **中高（明确 Tauri 2 + Rust 专项）**：但默认禁用权限表与 `capabilities` 同步逻辑耦合 Knovum 习惯 | **强**：技术栈与触发场景极其清晰 | **高价值但有 Bug**：2 个脚本方向对，但存在 Tauri 默认配置误报与 Rust 词法 Bug | **优秀**：边界明确，References 密度高 | **中**：需补齐 Rust 词法与真实仓库验证 | **保留并重点修复（P0）** |
| **`sqlite-migration-guard`** | **高**：基于 `git merge-base` 防误改已发布迁移 + FTS5 触发器防写放大，均为真实生产事故高发点 | **中（SQLite 通用，但 `raw_sql` 与 `shipped({prev})` 耦合 Rust/Knovum）** | **强**：数据库迁移评审场景高度明确 | **高价值但有 2 个 Critical 缺陷**：漏检未提交工作区变更；历史 SQL 静态扫描与不可变性自相矛盾 | **良好**：简洁清晰，但未说明工作区限制 | **高**：脚本短小，修复后极易维护 | **保留并修复 Critical 缺陷（P0）** |
| **`i18n-catalog-governance`** | **中高**：多语种复数完备性、占位符对等、动态前缀防重叠、测试选择器棘轮基线均为真实痛点 | **中低**：词库脚本强绑定「每语言嵌套目录 + `vue-i18n` `{x}`/`\|`」；选择器脚本误伤普通单元测试 `"text="` 字符串 | **中（内部劈裂）**：词库治理与测试选择器审计触发场景不同，后者挂在 i18n 下不易被测试任务触发 | **强但偏重**：`audit-test-selectors.mjs` 近 400 行自写词法器（违背自身 250 行规范），维护成本高 | **良好**：但融合两类任务后 Description 偏长 | **中低**：自研 JS 词法器维护风险高，易被边界语法击穿 | **保留并重构（P1）**：词库支持单文件/多格式；选择器拆出或改轻量 AST/ESLint 模板 |
| **`architecture-guardrails`** | **中高（两极分化）**：`references/` 中的分层、破环（L0 原语/Hook 反转）、注册表与 `depcruise`/`knip` 范式价值高；但 3 个脚本默认规则过激 | **低（伪通用）**：默认把 Knovum 命名洁癖（禁 `Card.vue`/`utils/`/`composables/`/`domain/`/Rust `foo.rs+foo/`）当通用错误，跨仓大面积误报 | **强**：架构治理与重构审计是高频入口 | **过犹不及**：行数/布局检查有效，但用正则/文件名硬禁常见框架约定属于越界 | **良好**：能区分脚本检测与 Agent 架构判断 | **中**：Python AST 缺异常处理；`src-tauri/src` 默认路径残留 | **保留并大改（P1）**：默认规则极简化 + 改为 Opt-in Preset + 吸收 `docs-integrity-guard` |
| **`docs-integrity-guard`** | **中低**：链接与废弃术语防回潮有用，但独立触发频率低、单靠原生 Agent 或 40 行 CI 脚本即可完成 | **高**：逻辑简单，但未剥离行内代码反引号，且示例路径在自身文档上就会误报 | **弱**：单个链接检查脚本不值得独立占一个 Skill 槽位和上下文索引 | **合理但单薄**：仅 1 个脚本，缺少 `#anchor` 校验与行内代码跳过 | **合格**：简洁，但增量指导极少 | **高** | **合并（P1）**：并入 `architecture-guardrails` 作为重构后文档同步子能力 |
| **`ci-quality-pipeline`** | **低（作为 Skill）**：两篇 `references/`（CI 成本治理、Cargo profile）有文档价值，但作为 Skill 缺乏可执行增量 | **中低**：`run-phased-checks.mjs` 是自造轮子任务运行器；workflow 审计把 Knovum 的「PR 不跑 audit」硬编码为通用错误 | **弱**：真实项目中 CI 优化多为一次性配置，非高频 Agent 任务 | **过度工程 + 误报**：自造无流式/无信号清理运行器；YAML 审计不剥注释、不认 job 级 `permissions` | **一般**：偏向通用 CI 建议，Agent 原生已具备大部分知识 | **差**：与 `actionlint`/`turbo`/`just` 竞争，毫无维护优势 | **降级为普通文档并删除 Skill（P1）** |
| **`dependency-supply-chain`** | **低（作为 Skill）**：OSS-First 评估与 CVE 豁免原则是好规范，但属于「10 行 `AGENTS.md` + PR 模板」级别，包装成 Skill 属 Prompt Wrapping | **中低**：无手工配置几乎不工作；`minimumReleaseAge` 仅限 pnpm v10+；TOML 解析器脆弱 | **弱**：很难在日常开发中被 Agent 准确且必要地单独触发 | **伪自动化**：把 `package.json` 禁用名单配置搬到另一个 JSON 文件校验，增量极低 | **一般**：决策流程几乎是通用工程常识 | **中低**：自写 TOML 正则脆弱，长期收益低于成本 | **降级为文档/PR 模板并删除 Skill（P1）** |

---

### 2.2 典型场景压力测试与「使用 Skill vs 仅用原生 Agent」对照

| 模拟真实任务场景 | 跨项目环境推演 | 使用当前 Skill 的表现（静态推演） | 仅用原生 Agent 的表现 | 增量价值结论 |
| :--- | :--- | :--- | :--- | :--- |
| **场景 1**：在 Tauri 2 应用新增一个调用 `window.show()` 的命令与 capability 文件 | 任意 Tauri 2 + Rust 桌面项目 | `audit-tauri-commands.mjs` 能稳定抓出同步 `fn` 导致 WebView2 死锁；`SKILL.md` 提醒 `secrets.db` DELETE 模式与最小权限。**但**在默认 Tauri 2 项目（未显式写 `app.security.capabilities`）运行 `audit-tauri-security.mjs` 会误报 `capability-list-sync`，且用官方 `updater` 插件会误报 `forbidden-capability-permission`。 | 原生 Agent **经常写出同步 `fn` 调用 `.show()`**（在 macOS 正常、Windows WebView2 死锁），也常忘记把新 capability 文件同步加入 `tauri.conf.json` 或忘记 target-gate `objc2`/`windows-sys`。 | **显著正增量**（修复默认配置 Bug 后为本套最具壁垒的 Skill） |
| **场景 2**：修改 SQLite 表结构，开发者不小心直接改了已发布的 `0001_init.sql`（尚未 commit），并加了一个 FTS5 `AFTER UPDATE` 触发器 | 任意 Rust/Node/Python SQLite 项目 | **翻车点 1**：未 commit 时运行 `check-migration-immutability.mjs` 仅比对 `forkPoint..HEAD`，直接放行通过！<br>**翻车点 2**：若 `0001_init.sql` 历史上已有无守卫触发器且在 `0003` 修复，`audit-sqlite-schema.mjs` 仍永久报错 `0001`，而另一个脚本禁止改 `0001`！ | 原生 Agent 若不知项目已发版，很可能直接编辑 `0001_init.sql` 导致用户线上数据库校验和崩溃；且经常写出无 `UPDATE OF` 的 FTS5 触发器。 | **高正增量，但前提是修复上述 2 个 Critical 缺陷** |
| **场景 3**：对一个标准 Next.js + React（或 Nuxt 3 + Vue）项目做架构审计 | 非 Knovum 的现代 Node.js 项目 | 运行 `audit-frontend-structure.mjs` 直接爆出几十上百条误报：`composables/`、`utils/`、`types/`、`components/`、`Card.vue`、`index.ts` 全被标红；`audit-file-budget.mjs` 根本扫不到 `packages/` 除非手写配置。Agent 反而被误导去把正常项目改成 Knovum 目录结构。 | 原生 Agent 会尊重宿主项目既有架构（如 Nuxt 的 `composables/` 或 DDD 的 `domain/`），不会瞎报错。 | **当前为负增量（误导性强）**；必须改为“零偏见默认 + Opt-in 预设” |
| **场景 4**：对一个纯 Rust CLI 项目做模块布局审计 | 非 Node.js 项目 | 1) 需要额外安装 Node.js ≥22 才能跑脚本；2) 运行 `audit-module-layout.mjs` 把 Rust 2018 官方推荐的 `foo.rs + foo/` 布局当成错误拦截；3) `audit-file-budget.mjs` 默认扫描 `src-tauri/src` 找不到目标。 | 原生 Agent 直接使用 `cargo clippy`、`cargo-modules` 等原生 Rust 生态工具。 | **负增量**（暴露了 Node 运行时假设与 Knovum 风格强加） |
| **场景 5**：给多语言 Vue 项目新增 2 个翻译 Key，并在 Vitest 单测中写了 `buttons.find(b => b.text() === 'Save')` | Vue 3 + `vue-i18n` 项目 | 1) 若项目用单文件 `locales/en.json`（而非 `locales/en/*.json` 目录），`audit-i18n-catalog.mjs` 直接报 `missing-base-locale` 无法运行；2) 测试文件若含 `"text=abc"` 模拟 query 字符串会被 `audit-test-selectors.mjs` 误报 `e2e-text-selector`；3) 用户只写单测时，Agent 极少会联想到去激活 `i18n-catalog-governance`。 | 原生 Agent 常漏改俄语 3 复数或忘同步 10+ 语种的占位符，也常习惯性写 `b.text() === 'Save'` 定位按钮。 | **潜在高增量，但受限于单文件不支持与触发路径错位** |
| **场景 6**：给新仓库配 GitHub Actions PR 门禁，或评估引入一个新依赖 | 任意语言仓库 | `ci-quality-pipeline` 引导用户引入自制 `run-phased-checks.mjs` 和 JSON 配置，反而增加陌生抽象；`audit-github-workflows.mjs` 对注释里的 `cargo deny check advisories` 误报，对 job 级 `permissions` 误报。`dependency-supply-chain` 需要先手写 `dep-policy.json` 才能检查，毫无开箱收益。 | 原生 Agent 直接用 `package.json`/Turborepo/`just` + `actionlint` + 常规选型评估完成，更快、更贴合生态惯例。 | **几乎无增量甚至负增量**（建议降级为文档、删除 Skill） |

---

## 三、问题清单（按严重程度分级）

### Critical（影响实际可用性、可靠性或存在逻辑矛盾）

#### C1. 全量脚本与测试零实测执行，且与宿主仓库自身门禁存在自相矛盾
- **涉及文件**：`.agents/skills/*/scripts/*.mjs`、`.agents/skills/*/tests/*.test.mjs`、`knip.json`、`.oxlintrc.json`、`.oxfmtrc.json`
- **具体问题**：13 个脚本与 8 个测试文件通过远程 API 直接写入，未执行过 `node --test` 或 `pnpm check:web`。同时 `i18n-catalog-governance/scripts/audit-test-selectors.mjs`（约 370+ 非空行，`scanJsLexical` 单函数超 180 行且圈复杂度远超 10）与 `audit-i18n-catalog.mjs`（约 255+ 非空行）直接违反了本仓库 `architecture-guardrails` 自身设定的 `.mjs <= 250` 行与复杂度 `<= 10` 规范。
- **产生原因**：一次性批量生成并远程推送，缺少本地执行闭环与 dogfooding（用自己的规则检查自己）。
- **实际影响**：不能保证测试全部通过，且可能破坏 Knovum 本仓的 `oxfmt`/`oxlint`/`knip` 检查（取决于工具是否跳过隐藏目录 `.agents/`，*待本地实测确认*）。
- **建议解决方式**：后续任何改造必须在本地或 CI 跑通 `node --test ".agents/skills/*/tests/*.test.mjs"` 与 `pnpm check:web`，并确保所有保留脚本遵守统一复杂度与拆分标准。

#### C2. `check-migration-immutability.mjs` 存在工作区未提交变更盲区，Agent 编码期间会漏报
- **涉及文件**：`.agents/skills/sqlite-migration-guard/scripts/check-migration-immutability.mjs`（第 18 行）
- **具体问题**：脚本固定执行 `git diff --name-only --diff-filter=MDR <forkPoint> <head>`。当开发者或 Agent 在本地工作区直接修改了 `0001_init.sql` 但尚未 `git commit` 时，`HEAD` 未变，脚本返回 `ok: true`（exit 0）。此外，默认 glob `**/migrations/*.sql` 在部分 Git 版本下不匹配仓库根目录 `migrations/*.sql`，且 `--diff-filter=MDR` 遗漏了类型变更 `T`。
- **产生原因**：直接照搬了仅运行在 PR CI 上的 `.github/workflows/quality.yml` 逻辑，忽略了 Agent 在本地工作区提交前调用的场景。
- **实际影响**：Agent 在修改代码后、提交前调用该 Skill 自检，会收到「检查通过」的虚假绿灯，直到推上 CI 才失败。
- **建议解决方式**：增加 `--include-working-tree`（默认在 `--head HEAD` 时开启，直接 `git diff --diff-filter=MDRT <forkPoint>` 对比工作树，并兼顾暂存区）；使用 `:(glob)**/migrations/*.sql` 或同时匹配顶层路径。

#### C3. `audit-sqlite-schema.mjs` 扫描历史迁移文件，与“已发布迁移不可变”直接自相矛盾
- **涉及文件**：`.agents/skills/sqlite-migration-guard/scripts/audit-sqlite-schema.mjs`（第 47–64 行）
- **具体问题**：脚本遍历目录下所有历史 `.sql` 文件检查无守卫 FTS `AFTER UPDATE` 触发器。如果 `0001_init.sql` 曾发布过一个无守卫触发器，后来在 `0005_fix_fts_trigger.sql` 中 `DROP TRIGGER` 并重建为带守卫版本，静态扫描器依然会对冻结的 `0001_init.sql` 永久报错——而同一个 Skill 的另一个脚本又禁止修改 `0001_init.sql`。此外，正则 `CREATE TRIGGER ... END;` 遇到触发器内部的 `CASE ... END` 语句可能错误截断。
- **产生原因**：将原本在运行时查询 SQLite `sqlite_master`（反映最终迁移态）的测试强行简化为对所有历史 `.sql` 文件的正则扫描。
- **实际影响**：在真实迭代过的 SQLite 仓库中造成无解死锁。
- **建议解决方式**：要么通过解析 `DROP TRIGGER` 追踪最终存活触发器状态（或通过 `node:sqlite` / `sqlite3` CLI 内存建库查询 `sqlite_master`），要么支持 `--since-ref` 仅对新增迁移文件执行静态拦截。

#### C4. `audit-tauri-commands.mjs` 的 Rust 词法剥离无法处理原始字符串与字符字面量，会导致大括号计数崩溃
- **涉及文件**：`.agents/skills/tauri-desktop-hardening/scripts/audit-tauri-commands.mjs`（第 12–16、31–57、60 行）
- **具体问题**：
  1. `stripCommentsAndStrings` 不识别 Rust 原始字符串（`r#"..."#`）与字符字面量（`'{'`、`'}'`），代码中出现 `ch == '{'` 或 JSON 原始字符串会导致 `brace` 计数错乱，函数体截断或吞噬后续函数。
  2. `extractCommandBlock` 用 `/\bfn\s+[A-Za-z0-9_]+/` 寻找函数头时未先剥离注释，若 `#[tauri::command]` 下方有 `/// Calls fn helper()` 注释会误定位。
  3. `sigMatch` 的 `\(([\s\S]*?)\)` 遇到元组参数 `pos: (i32, i32)` 或参数属性会提前在第一个 `)` 截断。
  4. `WINDOW_MUTATION_CALLS` 遗漏 `.close()`、`.minimize()`、`.maximize()` 等同样会在 WebView2 死锁的同步窗口调用。
- **产生原因**：用 4 行正则模拟 Rust 语法解析。
- **实际影响**：在复杂 Rust 文件中出现误报（把 10 行命令算成 200 行）或漏报（错过真正的同步窗口死锁）。
- **建议解决方式**：编写极简状态机跳过 Rust 注释/普通字符串/原始字符串/字符字面量，并正确配对签名括号；同时明确标注仅检测直接调用，间接 helper 需由 Agent 人工复核。

---

### High（明显影响通用性、架构合理性或核心价值）

#### H1. `architecture-guardrails` 将 Knovum 内部目录与命名偏好设为全局默认错误（严重的 Project Coupling）
- **涉及文件**：`.agents/skills/architecture-guardrails/scripts/audit-frontend-structure.mjs`（第 6–25 行）、`audit-file-budget.mjs`（第 45–50 行）、`audit-module-layout.mjs`（第 138 行）
- **具体问题**：
  1. 默认封禁 `application`/`domain`/`infrastructure`/`services`/`utils`/`helpers`/`composables`/`types`/`schemas` 目录，默认封禁 `Card.vue`/`List.vue`/`Row.vue`/`Widget.vue` 后缀与 `index.ts` barrel——这些在 React/Next.js、Vue/Nuxt、shadcn-vue 和 DDD 项目中都是正常约定。
  2. `audit-module-layout.mjs` 默认封禁 Rust 的 `foo.rs + foo/` 布局，但这是 **Rust 2018+ 官方推荐的现代模块风格**（与 `foo/mod.rs` 二选一），把它作为通用 Rust 报错违背社区主流。
  3. `audit-file-budget.mjs` 的 `defaultTargets` 默认硬编码 Knovum 路径 `src-tauri/src`（`maxDepth: 5`）和 `python/src`。
- **产生原因**：从 `scripts/check-frontend-structure.mjs` 和 `src-tauri/src/architecture_tests.rs` 迁出时，仅做了可配置化，未把「默认策略」回退到无争议的通用基线。
- **实际影响**：迁移到任何非 Knovum 仓库立即刷屏误报，用户第一印象即为“不可用”。
- **建议解决方式**：将默认规则降级为极少数无争议基线（如文件大小预算需显式 `--targets` 或自动探测 `Cargo.toml`/`pyproject.toml`/`package.json`），将 Knovum 严格命名/目录/`mod.rs` 约定移入独立的 `--preset strict-modular` 可选预设。

#### H2. `audit-tauri-security.mjs` 在默认 Tauri 2 项目中必然误报，且混入 Knovum 专属禁用权限
- **涉及文件**：`.agents/skills/tauri-desktop-hardening/scripts/audit-tauri-security.mjs`（第 6–8、64–73、82 行）
- **具体问题**：
  1. Tauri 2 规范中，若 `tauri.conf.json` 省略 `app.security.capabilities`，Tauri 自动启用 `capabilities/` 下的全部文件。脚本将其当作 `[]` 比对，导致标准 Tauri 2 项目 100% 误报 `capability-list-sync`。
  2. `DEFAULT_FORBIDDEN_PERM` 默认封禁 `updater:`、`http:`、`notification:default`、`notification:allow-notify`、`core:window:allow-set-progress-bar`，这完全是 Knovum 用自定义 `desktop` 插件替代官方插件后的专属规则。
  3. `tauri-plugin-sql` 检测未剥离 `Cargo.toml` 注释，注释中提及也会误报。
- **产生原因**：直接移植 `scripts/desktop/__tests__/tauri-config.test.mjs` 的项目断言。
- **实际影响**：任何使用官方 Tauri updater/notification 插件或默认配置的项目无法直接通过检查。
- **建议解决方式**：`app.security.capabilities` 未声明时跳过列表比对（仅提示未显式列举）；默认禁用权限仅保留高危通用项（`shell:allow-execute` 泛权、`fs:default`、`$HOME`、`sql:`）；其余作为可配置扩展项。

#### H3. `audit-i18n-catalog.mjs` 强绑定 Knovum 嵌套目录 + `vue-i18n` 格式，且 `" | "` 复数检测易误报
- **涉及文件**：`.agents/skills/i18n-catalog-governance/scripts/audit-i18n-catalog.mjs`（第 149–156、166、70、106 行）
- **具体问题**：
  1. 强制要求 `locales/<locale>/**/*.json` 目录结构，不支持绝大多数前端项目使用的单文件模式（`locales/en.json`、`locales/zh-CN.json`）。
  2. 只要英文文案包含 `" | "`（例如页面标题 `"Settings | MyApp"`），就误判为复数 Key 并强制要求俄语提供 3 段 ` | `。
  3. 源码扫描 `callPattern` 未剥离 JS/TS/HTML 注释，注释掉的 `// t("old.key")` 会触发 `missing-static-key`。
- **产生原因**：从 Knovum 的 Vitest 用例直接平移，未考虑通用 i18n 目录形态与文案边缘情况。
- **实际影响**：离开 Knovum 式分片目录结构直接失效，且存在误报。
- **建议解决方式**：自动兼容单文件 `<localesDir>/<locale>.json` 与分片目录 `<localesDir>/<locale>/**/*.json`；复数检测要求同时包含 `{count}`/`{n}` 占位符或由配置显式声明规则；复用注释剥离避免注释误报。

#### H4. `audit-test-selectors.mjs` 的挂靠位置错位（触发盲区）且 `text=` 正则误伤普通单元测试
- **涉及文件**：`.agents/skills/i18n-catalog-governance/scripts/audit-test-selectors.mjs`（第 10、338–347 行）、`SKILL.md`
- **具体问题**：
  1. **架构归属错位**：把测试选择器审计塞进 `i18n-catalog-governance`，导致 Agent 在编写或审查前端单测/E2E 测试时几乎不会触发该 Skill。
  2. **高概率误报**：`E2E_TEXT_SELECTOR` 对所有测试文件的所有字符串字面量匹配 `^text=`，任何单元测试里的 query string 或 fixture（如 `"text=hello"`）都会被误判为 Playwright 文本选择器。
  3. **过度自研词法器**：手写 190 行 JS 词法状态机（仍无法完美区分 `if (a) /re/` 等上下文正则），维护成本远高于直接给出 ESLint/Oxlint AST 规则模板或轻量化匹配。
- **产生原因**：临时将外部脚本并入最接近的现有 Skill，且为零依赖强行手写完整 JS 词法器。
- **实际影响**：测试任务中发现率低、非 E2E 单测出现误报、脚本超长难维护。
- **建议解决方式**：将 `E2E_TEXT_SELECTOR` 限定为仅在 locator/选择器调用上下文（如 `locator(`、`$(`、`$$(`）内生效，或仅对 `*.spec.*`/E2E 目录启用；并将测试选择器治理与 i18n 解耦（或在 Skill 命名/Description 中明确拆分边界）。

#### H5. `ci-quality-pipeline` 与 `dependency-supply-chain` 属于典型“文档伪装 + 伪自动化”，维护成本高于增量收益
- **涉及文件**：`.agents/skills/ci-quality-pipeline/**`、`.agents/skills/dependency-supply-chain/**`
- **具体问题**：
  1. `run-phased-checks.mjs` 无流式输出、无 `SIGINT` 子进程树清理、Windows 仅对 `localBin` 做了 `ComSpec` 包装而漏掉 `cmd: "pnpm"`，本质是劣于 `just`/`turbo`/`mise` 的自造任务运行器。
  2. `audit-github-workflows.mjs` 不剥离 YAML `#` 注释（会在注释上误报 `pr-deterministic-gate`）、不识别 `on: pull_request` 标量写法、不识别更细粒度的 job 级 `permissions:`，且把 Knovum 的「PR 禁跑 advisory audit」强加为通用错误。
  3. `audit-dep-policy.mjs` 的 TOML `ignore = [...]` 非贪婪正则遇 `reason` 内含 `]`（如 `"see [PR #1]"`）会直接截断漏检；`isExactVersion` 会把 `"npm:pkg@^1.0.0"` 误判为精确锁定；离开手工 JSON 配置后几乎无开箱价值。
- **产生原因**：盘点阶段追求覆盖 `docs/engineering-standards.md` 和 `docs/dependency-policy.md` 全量资产，将更适合做文档/PR 模板的经验强行包装成了带脚本的 Skill。
- **实际影响**：增加 Agent 发现阶段上下文噪声、诱导跨项目引入脆弱自造轮子。
- **建议解决方式**：将两者的核心方法论降级回归为普通工程参考文档（如仓库模板文档或 `docs/`），从 `.agents/skills/` 中移除这两个 Skill。

#### H6. `audit-sqlite-schema.mjs` 残留 Knovum 专属默认参数 `shipped({prev})` 与纯 Rust 耦合
- **涉及文件**：`.agents/skills/sqlite-migration-guard/scripts/audit-sqlite-schema.mjs`（第 73、104–129、152 行）
- **具体问题**：`--upgrade-pattern` 默认值为 `"shipped({prev})"`，这是 Knovum `src-tauri/src/spaces/db/tests/upgrades.rs` 里的私有函数名；`auditRawSql` 仅硬编码扫描 `.rs` 中的 `sqlx::raw_sql`。
- **实际影响**：非 Knovum 项目若传入 `--upgrades-test` 会莫名要求代码里出现 `shipped(N)`；Node/Python SQLite 项目无法使用 `raw_sql` 检查。
- **建议解决方式**：取消 `"shipped({prev})"` 默认值（要求用户显式提供 `--upgrade-pattern` 才启用该检查）；在 `SKILL.md` 中明确标注 `raw_sql` 检查为可选的 Rust/SQLx 专项规则。

---

### Medium（存在可观的质量提升空间）

#### M1. `check-docs-integrity.mjs` 未剥离行内代码反引号，且示例路径在 Skill 自身文档上即误报
- **涉及文件**：`.agents/skills/docs-integrity-guard/scripts/check-docs-integrity.mjs`（第 14–16、58–99 行）
- **具体问题**：`stripFencedCodeBlocks` 仅移除围栏代码块，不移除行内 `` `...` ``，导致文档里解释 Markdown 语法 `` `[text](missing.md)` `` 触发误报；未对相对链接执行 `decodeURIComponent`（含空格 `%20` 文件名误报）；反引号路径正则会将文档示例路径（如 `src/features/billing/billing-store.ts`）误判为缺失的真实文件。
- **建议解决方式**：检查链接前先屏蔽行内代码跨度、对路径做 `decodeURIComponent`，并提供配置项跳过示例路径或仅在配置开启时启用反引号路径校验。

#### M2. `audit-frontend-structure.mjs` 的测试文件名正则与自定义正则异常处理缺陷
- **涉及文件**：`.agents/skills/architecture-guardrails/scripts/audit-frontend-structure.mjs`（第 22、52 行）
- **具体问题**：`TEST_TS` 拒绝合法的 `MyComponent.spec.ts` 却意外放行 `MyComponent.test.test.ts`；用户配置里若写出非法正则，`new RegExp(rule.pattern)` 抛出未捕获栈追踪而非友好 `exit 2`。
- **建议解决方式**：修正正则为 `/^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec))?\.tsx?$/u`；在加载配置时预编译并 `try/catch` 所有自定义正则。

#### M3. `audit-module-layout.mjs` 的 Python AST 检查误报 `from __future__ import` 且缺语法错误兜底
- **涉及文件**：`.agents/skills/architecture-guardrails/scripts/audit-module-layout.mjs`（第 7–18 行）
- **具体问题**：`__init__.py` 中合法的 `from __future__ import annotations` 会被判为违规重导出；若任意文件存在临时语法错误，`ast.parse` 直接崩溃导致整个目录其他文件漏检。
- **建议解决方式**：放行 `ast.ImportFrom` 中 `module == "__future__"`；对单文件 `SyntaxError` 捕获并转为结构化告警。

#### M4. `SKILL.md` Frontmatter 缺少最小兼容声明与脚本执行前提（Node ≥22）
- **涉及文件**：全部 7 个 `.agents/skills/*/SKILL.md`
- **具体问题**：脚本使用了 `node:util` `parseArgs` 等现代 API，且依赖 Node.js ≥22（`README.md` 写了，但各个独立的 `SKILL.md` 没有在 Frontmatter `compatibility` 或正文说明）。跨仓仅拷贝单个 Skill 目录时，使用者和 Agent 看不到环境要求。
- **建议解决方式**：在保留的每个 `SKILL.md` 的 Frontmatter 加入 `compatibility: "Requires Node.js >= 22"`（需要 `git` 或 `python3` 的一并写明）。

---

### Low（细节优化与长期维护建议）

#### L1. `tauri-desktop-hardening` 的 `audit-tauri-commands.mjs` 将风格规则与安全规则混在同一退出码
- **涉及文件**：`.agents/skills/tauri-desktop-hardening/scripts/audit-tauri-commands.mjs`（第 66–88 行）
- **具体问题**：`async-window-mutation`（会造成 Windows 真实死锁）与 `no-compound-command-name`（`_and_` 命名偏好）混合报告，且无 `--only` 或严重级别区分。
- **建议解决方式**：输出增加 `severity: "error" | "warn"`，默认仅将安全/死锁类规则作为 `error`，风格类规则改为可配置或 `warn`。

#### L2. Knovum 仓库内存在「项目脚本」与「Skill 脚本」双轨并存风险
- **涉及文件**：`scripts/check-docs-links.mjs`、`scripts/check-frontend-structure.mjs`、`scripts/check-vue-sfc-size.mjs`、`scripts/check.mjs` vs `.agents/skills/*/scripts/*.mjs`
- **具体问题**：目前两套脚本各自独立存在，后续若只改 `scripts/` 不改 `.agents/skills/`，规范会迅速分叉。
- **建议解决方式**：待保留的 Skills 在下一阶段定型并通过实测后，让 Knovum 通过项目级配置文件直接调用或以测试对齐，避免双轨漂移。

---

## 四、架构优化建议（7 → 4 精简高信号方案）

### 4.1 逐项处置决策

- **推荐保留并修复（2 个技术栈专项核心）**：
  1. **`tauri-desktop-hardening`**：明确为 Tauri 2 + Rust 专项；修复默认 capability 行为、收窄默认禁用权限、加固 Rust 词法扫描。
  2. **`sqlite-migration-guard`**：明确为 SQLite/SQLx 专项；修复工作区未提交变更检测、消除历史迁移静态扫描矛盾、移除 `shipped({prev})` 硬编码。
- **推荐保留并重构（2 个通用/前端能力）**：
  3. **`architecture-guardrails`（合并 `docs-integrity-guard`）**：聚焦「模块分层与破环决策 + 真实静态工具配置模板（`dependency-cruiser`/`oxlint`/`knip`/Tarjan DAG）+ 零偏见文件预算 + 重构后文档路径/术语防漂移（吸收 `check-docs-integrity.mjs`）」。将 Knovum 严格目录/命名规则下沉为显式 Opt-in `--preset strict-modular`。
  4. **`i18n-catalog-governance`**：聚焦多语言前端词库治理，支持单文件与分片目录两种常见布局、修复 `" | "` 误判与注释误报；`audit-test-selectors.mjs` 收敛 E2E 文本选择器作用域、缩减脚本体积并在 `SKILL.md` / Description 中明确其作为「多语言 UI 测试防文案耦合」的配套能力（如未来沉淀出更广泛的测试工程规范，再考虑独立，目前**不建议单独为它新建第 5 个 Skill**）。
- **建议合并（1 个）**：
  - `docs-integrity-guard` → 合并入 `architecture-guardrails`（作为重构与治理闭环的 `scripts/check-docs-integrity.mjs`）。
- **建议降级为普通文档并从 `.agents/skills/` 删除（2 个）**：
  - `ci-quality-pipeline` → 删除 Skill 目录及 `run-phased-checks.mjs` / `audit-github-workflows.mjs`；将 `ci-cost-and-caching.md` 与 `cargo-dev-profile-tuning.md` 归档回项目文档（`docs/engineering-standards.md` 与 `docs/packaging.md` 本已包含这些内容，无需重复维护）。
  - `dependency-supply-chain` → 删除 Skill 目录及 `audit-dep-policy.mjs`；保留既有 `docs/oss-first.md`、`docs/dependency-policy.md` 与 PR 模板即可。
- **是否需要新增其他 Skill？**
  **不建议新增任何 Skill。** 当前核心矛盾是去伪存真与消除缺陷，而非扩大目录规模。

### 4.2 推荐的最终 `.agents/skills/` 目录结构

```text
.agents/
└── skills/
    ├── README.md
    ├── architecture-guardrails/              # 通用：分层、破环、预算、文档路径/词表防漂移
    │   ├── SKILL.md
    │   ├── scripts/
    │   │   ├── audit-file-budget.mjs         # 自动探测或配置驱动，无 Knovum 路径硬编码
    │   │   ├── audit-structure.mjs           # 极简无偏见默认 + --preset strict-modular
    │   │   └── check-docs-integrity.mjs      # 合并自 docs-integrity-guard（修复行内代码误报）
    │   ├── references/
    │   │   ├── layering-and-cycles.md
    │   │   ├── frontend-depcruise-template.md
    │   │   └── doc-architecture-pattern.md
    │   ├── assets/
    │   │   └── guardrails.example.json
    │   └── tests/
    ├── tauri-desktop-hardening/              # 专项：Tauri 2 + Rust 桌面安全、IPC 死锁与发布
    │   ├── SKILL.md
    │   ├── scripts/
    │   │   ├── audit-tauri-security.mjs      # 兼容默认 Tauri 2 配置 + 合理默认危权集
    │   │   └── audit-tauri-commands.mjs      # 状态机剥离 Rust 字符串/注释 + 严重级别分层
    │   ├── references/
    │   │   ├── capability-and-secrets-model.md
    │   │   ├── contract-codegen-pattern.md
    │   │   └── desktop-packaging-release.md
    │   ├── assets/
    │   │   └── tauri-guard.example.json
    │   └── tests/
    ├── sqlite-migration-guard/               # 专项：SQLite/SQLx 追加式迁移与 Schema 守卫
    │   ├── SKILL.md
    │   ├── scripts/
    │   │   ├── check-migration-immutability.mjs  # 支持工作区未提交变更 + 顶层路径
    │   │   └── audit-sqlite-schema.mjs           # 仅查新增或追踪最终存活触发器，去 Knovum 默认值
    │   ├── references/
    │   │   └── append-only-migration-policy.md
    │   └── tests/
    └── i18n-catalog-governance/              # 专项：多语言 JSON 词库 + 防文案耦合测试选择器
        ├── SKILL.md
        ├── scripts/
        │   ├── audit-i18n-catalog.mjs        # 支持单文件 & 分片目录，修复复数与注释误报
        │   └── audit-test-selectors.mjs      # 修复 text= 误报，精简拆分 ≤250 行
        ├── references/
        │   └── locale-governance-guide.md
        ├── assets/
        │   ├── i18n-guard.example.json
        │   └── selector-baseline.example.json
        └── tests/
```

**职责边界与组合关系**：4 个 Skill 彼此完全独立、零共享代码依赖：
- 架构治理与重构收口 → `architecture-guardrails`（含文档同步）
- Tauri 2 桌面端命令/权限/发布 → `tauri-desktop-hardening`
- SQLite 迁移与触发器/外键变更 → `sqlite-migration-guard`
- 多语言文案与防文案耦合测试 → `i18n-catalog-governance`

---

## 五、改进优先级路线

| 优先级 | 行动项 | 预期收益 | 实施成本 |
| :---: | :--- | :--- | :---: |
| **P0（必须修复）** | 1. 修复 `check-migration-immutability.mjs` 工作区盲区 & `audit-sqlite-schema.mjs` 历史迁移自相矛盾与 `shipped({prev})` 硬编码<br>2. 修复 `audit-tauri-security.mjs` 默认 capability 误报与 Knovum 专属禁用权限表；修复 `audit-tauri-commands.mjs` Rust 词法剥离 Bug<br>3. 在本地/CI 真实运行 `node --test` 与 `pnpm check:web`，解决与宿主 `oxlint`/`oxfmt`/`knip` 的潜在冲突 | 消除致命可靠性缺陷与误报，让高价值 Skill 真正可用 | 中 |
| **P1（核心架构与通用性）** | 1. 精简体系为 4 个 Skill：移除 `ci-quality-pipeline` 与 `dependency-supply-chain`，将 `docs-integrity-guard` 合并入 `architecture-guardrails`<br>2. 重构 `architecture-guardrails` 脚本默认策略为无偏见基线 + `--preset strict-modular`，移除对 Rust `foo.rs+foo/` 的默认封禁<br>3. 升级 `audit-i18n-catalog.mjs` 支持单文件 locale、修复 `" | "` 与注释误报；修复 `audit-test-selectors.mjs` 的 `text=` 误报并拆分为合规模块 | 显著提升跨项目迁移成功率与 Agent 触发信噪比，砍掉 40% 维护负担 | 中 |
| **P2（维护性与体验）** | 1. 修正 `check-docs-integrity.mjs` 行内代码跳过与 URL 解码<br>2. 修正 `audit-frontend-structure.mjs` 测试文件名正则与自定义正则错误处理<br>3. 为保留的 4 个 `SKILL.md` 补全 Frontmatter `compatibility` 字段<br>4. 在 `audit-tauri-commands.mjs` 区分 `error`/`warn` 级别 | 提升边界鲁棒性与开箱体验 | 低 |
| **P3（暂不投入）** | 1. 不自研全功能 JS/Rust/SQL AST 解析器（保持零依赖轻量定位，复杂语义交由原生 linter/编译器测试模板）<br>2. 暂不新增第 5 个 Skill（如 `static-site-seo-audit`） | 防止过度工程化与维护成本失控 | 零 |

---

## 六、正式沉淀验收标准（一票否决型门槛）

以下 5 项为**必要门槛（任一不通过即不得视为正式可复用资产，不可用其他项高分抵消）**：

1. **真实执行通过（可靠性门槛）**：在干净环境中执行 `node --test ".agents/skills/*/tests/*.test.mjs"` 100% 通过，且每个脚本在 Knovum 本仓及至少 1 个独立构造的跨风格项目（如标准 Next.js / 默认 Tauri 2 / 单文件 i18n / 含历史修复迁移的 SQLite 仓库）上零误报运行。
2. **零宿主污染（集成门槛）**：在 Knovum 仓库执行 `pnpm check:web` 零报错；保留的所有 `.mjs` 脚本自身满足可读性与文件预算约束（单文件不出现 400 行巨无霸函数）。
3. **无偏见默认 + 显式边界（通用性门槛）**：通用 Skill 默认运行在标准社区项目上零风格误报；技术栈专项 Skill 在 `description` 首句明确限定适用栈与排除场景；零项目专词或私有函数名硬编码。
4. **可验证的增量收益（价值门槛）**：每个保留 Skill 必须能举出至少 2 个「原生 Agent 经常犯错、而本 Skill 脚本或指令能稳定防住」的具体工程案例；否则降级为普通文档。
5. **渐进加载与低维护（效率门槛）**：单个 `SKILL.md` ≤ 120 行，Frontmatter 声明 `name`/`description`/`compatibility`，零跨 Skill 共享目录依赖，零第三方 npm/PyPI 运行时依赖。

---

## 七、陌生开源仓库视角的最终专业判断

> **假设这些 Skills 不是我们自己创建的，而是我在一个陌生的开源仓库中发现的，我是否会主动把它们引入自己的其他项目并愿意长期维护？**

**结论：不会整包引入；经过 P0/P1 修复后，我只会挑选引入其中的 2–3 个。**

- **我会主动引入并维护的**：
  - **修复后的 `tauri-desktop-hardening`**（只要我做 Tauri 2 + Rust 桌面端，一定会引入）：它的知识密度极高，WebView2 同步死锁、capability 清单同步、OS crate target-gate、`secrets.db` DELETE/0600 边界都是踩过血坑才总结出的高杠杆经验，原生 Agent 很难自发守住。
  - **修复后的 `sqlite-migration-guard`**（只要项目有已发布 SQLite 数据库，一定会引入）：`git merge-base` 防误改历史迁移 + FTS5 触发器守卫是明确、低维护、高回报的护栏。
  - **支持单文件模式并修复误报后的 `i18n-catalog-governance`**（多语言前端项目会引入）：俄语 3 复数、占位符对等、动态前缀防重叠以及棘轮式测试选择器基线都是很省心的机械活。
- **我不会引入、也不会维护的**：
  - **`ci-quality-pipeline`**：我不会在自己的项目里塞一个陌生仓库自制的 JSON 任务运行器，也不会用脆弱正则替代 `actionlint`。
  - **`dependency-supply-chain`**：我最多看一眼它的 Markdown 借鉴一下 `minimumReleaseAge` 和 `deny.toml` 写 `reason` 的好习惯，绝不会专门引入一个 Skill 和一套定制 JSON 策略去维护。
  - **当前默认状态的 `architecture-guardrails`**：现在它把作者自己的命名洁癖（禁 `Card.vue`、禁 `composables/`、禁 Rust `foo.rs+foo/`）当成普遍真理，引进来只会跟我的团队约定打架；只有等它退回「无偏见基线 + 可选预设 + 分层破环参考」，我才愿意引入。
