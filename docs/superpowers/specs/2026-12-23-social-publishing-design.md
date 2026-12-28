# Social Publishing Studio Design (#324)

**Date:** 2026-12-23
**Issue:** `madebyzan/knovum#324`
**Status:** Design specification ready for implementation planning

---

## 1. Intent & Why

Knovum already excels at capturing, connecting, reading, and synthesizing knowledge inside local-first Spaces. The missing bridge is **putting that knowledge to work externally**: turning a selected node—or a curated set of connected nodes—into genuinely publication-ready, platform-native social content and handing it directly into the user's own browser with formatting, typography, tags, and visual assets already in place, stopping right at the platform's **Publish** button for human review and confirmation.

This combines the creator ergonomics of tools like **CSDN 同步助手 / WechatSync / PublishPort / MultiPost** with Knovum's local-first knowledge provenance, AI adaptation, and strict privacy guarantees.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals

1. **Direct node-level entry**: Start publishing from any single selected node, image node, section, or multi-node canvas selection, and inspect past publish records from both the Space workbench and source nodes.
2. **Complete 10-platform coverage (International + China)**:
   - **China (6):** WeChat Official Account (`wechat_official`), Xiaohongshu (`xiaohongshu`), Zhihu (`zhihu`), Juejin (`juejin`), CSDN (`csdn`), Weibo (`weibo`).
   - **International (4):** X / Twitter (`x`), LinkedIn (`linkedin`), Reddit (`reddit`), Medium (`medium`).
3. **Three native content & formatting engines**:
   - **Long-form rich typography engine** (`wechat_official`, `zhihu`, `juejin`, `csdn`, `medium`): Markdown to WeChat-safe inline-CSS themed HTML (4 curated themes), `shiki` inline syntax highlighting, styled callouts/quotes, Mermaid diagram PNG export, cover image & digest.
   - **Visual knowledge card & asset engine** (`xiaohongshu`, plus social visuals): renders structured node highlights into crisp 3:4 (1080×1440), 4:5, or 16:9 PNG knowledge card decks, plus aspect-ratio / resolution / file-size validation & crop controls for existing node images/charts.
   - **Short-post & Thread composer** (`x`, `weibo`, `linkedin`, `reddit`): platform-accurate weighted character counting (e.g. X CJK=2, URL=23), multi-tweet Thread splitting/editing with per-tweet media binding, hashtag/topic formatting, subreddit hint.
4. **Source curation & provenance**:
   - Explicit multi-node ordering (`usePointerDrag`) + ability to pull in related/linked Space nodes.
   - Granular per-source toggles for own notes, linked evidence (default **OFF**), quotes, images/charts, and citations.
   - AI platform adaptation (`knovum_ai` streaming task) with tone, audience, language, length, and custom instructions—strictly preserving attribution, distinguishing user notes from quoted sources, and never fabricating citations.
5. **User's own browser as the primary delivery channel**:
   - Opens tabs in the user's daily Chrome/Edge/Arc/Brave browser via a first-party **Knovum Publish Companion MV3 extension** connected over Knovum's existing authenticated `local_gateway` loopback bridge—reusing the user's real browser login sessions with zero password/cookie extraction.
   - Auto-fills title, formatted HTML/Markdown body, thread items, tags, and uploads staged images/cards into the platform's real composer, then **pauses at the Publish button** for explicit user confirmation.
   - Includes **zero-extension Built-in Publish Browser Window** fallback (Tauri persistent Webview) sharing the **exact same single-source platform DOM adapter engine**, plus universal **Rich HTML / Markdown Copy + Asset Bundle Export + External Compose URL** fallback.
6. **Strict privacy & persistent auditability**:
   - Explicit Outbound Privacy Manifest shown before every dispatch.
   - Local SQLite publishing history (`spaces-db` append-only migration) preserving platform, channel, content snapshot, staged asset metadata, external URL, status lifecycle, and source-node provenance links.

### Non-Goals

- Unattended background auto-posting or clicking "Publish" without explicit human action.
- Scraping or storing user passwords or third-party session cookies inside Knovum.
- Adding cloud relay servers or third-party SaaS publishing backends.
- Adding new external npm/Cargo/Python dependencies (all required libraries—`markdown-it`, `shiki`, `mermaid`, `katex`, `dompurify`, `reka-ui`, `knovum_ai`, `knovum_media`, `local_gateway`, `spaces-db`, `tauri-plugin-clipboard-api`, `esbuild` via Vite—are already in the repository).

### Anti-Goals

- **No MVP shortcuts or stub platforms**: all 10 platforms must have real constraints, formatting rules, previews, DOM injection adapters, and clean clipboard/URL fallbacks.
- **No architectural drift**: zero dependency cycles, zero duplicated adapter or contract definitions (must pass `jscpd`, `depcruise`, `knip`, `frontend-audit`, `architecture_tests`, `check:contracts`, `cargo clippy -- -D warnings`, and 11-locale completeness tests).
- **No silent data exfiltration**: private attachments and hidden linked nodes never leave the workspace unless explicitly toggled on and confirmed in the outbound manifest.

---

## 3. Architectural Approaches Considered

| Approach                                                                                                                                  | Summary                                                                                                                                                                                                                                                                                                                             | Tradeoffs                                                                                                                                                                                                                      | Verdict               |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| **A. Built-in Tauri Publish Window only**                                                                                                 | Open isolated Tauri `WebviewWindowBuilder` with persistent sessions and inject platform DOM scripts.                                                                                                                                                                                                                                | Zero extension install, fully self-contained; **but** forces users to re-login inside Knovum instead of reusing their daily browser sessions, and some platforms restrict embedded webview OAuth flows.                        | Fallback channel only |
| **B. Chrome/Edge Companion Extension only**                                                                                               | Dispatch jobs over `local_gateway` to a Chrome MV3 extension that opens tabs in the user's real browser.                                                                                                                                                                                                                            | Reuses daily browser login state with lowest anti-bot risk; **but** unusable for auto-fill before the user installs the companion extension.                                                                                   | Primary channel       |
| **C. Unified Adapter Core + Multi-Channel Delivery (Extension Primary + Built-in Window Fallback + Clipboard/Export Universal Fallback)** | Build a platform-agnostic Publishing Studio and compile ONE canonical set of 10 platform DOM adapters shared across both the Chrome MV3 Companion Extension (primary) and Knovum's Built-in Publish Window (fallback), plus universal rich-copy/bundle export and a clean channel interface for future official OAuth/API adapters. | Slightly more initial wiring (`local_gateway` publish bridge + MV3 extension build script), **zero** duplicated adapter logic, delivers the exact user-browser experience while never dead-ending users without the extension. | **Selected**          |

---

## 4. System Architecture & Strict Layer Boundaries

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Frontend: src/features/spaces/publishing/ (Spaces L3 vertical slice)       │
│  ├─ platforms/   (10 platform specs, constraints, themes, renderers)       │
│  ├─ cards/       (3:4 / 4:5 / 16:9 PNG knowledge card canvas renderer)     │
│  ├─ drafting/    (AI stream client, source bundle state, thread splitter)  │
│  ├─ delivery/    (dispatch IPC client, companion status, clipboard/bundle) │
│  └─ presentation/(SpacePublishWorkbench + modular sub-views, <=280L each)  │
└───────────────┬──────────────────────────────────────────┬─────────────────┘
                │ Tauri IPC (spaces & ai commands)         │ Events
                ▼                                          │
┌──────────────────────────────┐     ┌─────────────────────┴─────────────────┐
│ L2: crates/ai (knovum_ai)    │     │ L3: src-tauri/src/spaces/publishing/  │
│  tasks/publishing/           │     │  ├─ contracts.rs (TS + JSON Schema)   │
│   prepare_social_post_stream │     │  ├─ source_bundle.rs (node extractor) │
│  (pure LLM task, no spaces)  │     │  ├─ assets.rs (crop/stage/bundle)     │
└──────────────────────────────┘     │  ├─ repository.rs (spaces-db SQLite)  │
                                     │  ├─ dispatch_queue.rs (job hub + SSE) │
                                     │  ├─ browser_window.rs (Tauri fallback)│
                                     │  └─ commands.rs (thin <=40L handlers) │
                                     └─────────────────────▲─────────────────┘
                                                           │ L4 → L3 (acyclic)
                                     ┌─────────────────────┴─────────────────┐
                                     │ L4: src-tauri/src/local_gateway/      │
                                     │  bridge/publish.rs                    │
                                     │   GET  /api/v1/publish/pending        │
                                     │   GET  /api/v1/publish/jobs/{id}      │
                                     │   GET  /api/v1/publish/jobs/{id}/     │
                                     │        assets/{asset_id}              │
                                     │   POST /api/v1/publish/jobs/{id}/     │
                                     │        report                         │
                                     │   POST /api/v1/publish/heartbeat      │
                                     └─────────────────────▲─────────────────┘
                                                           │ Loopback HTTP
                                                           │ Bearer + Origin
                                     ┌─────────────────────┴─────────────────┐
                                     │ browser-extensions/knovum-publish/    │
                                     │  Chrome/Edge MV3 Companion Extension  │
                                     │  (imports SINGLE-SOURCE adapters)     │
                                     └───────────────────────────────────────┘
```

### Acyclic Dependency Verification

- **Rust L0–L5 DAG (`src-tauri/src/architecture_tests.rs`)**:
  - `knovum_ai` (L2) knows nothing about `spaces` or `local_gateway`.
  - `spaces::publishing` (L3) depends only on `foundation`, `spaces-db`, `knovum_media`, and lower `spaces` modules (`assets::access`, `enrichment::node_payload`, `structure`, `db`). It NEVER imports `local_gateway`, `desktop`, `voices`, `backup`, or `app`.
  - `local_gateway::bridge::publish` (L4) depends downward on `crate::spaces::publishing`. This preserves strict acyclicity.
  - All Rust non-test files stay `<= 350` non-blank lines, nesting depth `<= 5`, `#[tauri::command]` handlers `<= 40` lines, tests in dedicated `tests/` modules.
- **Frontend Dependency Cruiser (`.dependency-cruiser.cjs`)**:
  - Add `publishing` to `spacesL3`.
  - `src/features/spaces/publishing/presentation/` and all `.vue` files NEVER import `src/foundation/ipc`, `*-ipc.ts`, or persistence adapters.
  - Canvas entry points (`SpaceCanvasNodeAccessActions.vue`, `SpaceCanvasMultiSelectionBar.vue`, `SpaceCanvasImageActionBar.vue`, `SpaceCanvasSectionActionBar.vue`) emit/invoke a lightweight capability action (`openPublishWorkbench`) owned by `spaces/session` or `SpaceView.vue` so L4 workbench mounts `SpacePublishWorkbench.vue` lazily via `defineAsyncComponent`.
  - Zero `index.ts` barrels, zero banned directory/file suffixes (see `scripts/checks/frontend/module-naming.mjs`), Vue SFC `<= 280` non-blank lines, TS `<= 250` non-blank lines, `usePointerDrag` instead of HTML5 drag-drop, `StrictOmit` instead of `Omit`, zero raw hex colors in `.vue` files.

---

## 5. Single-Source Cross-Language Contracts & Database Schema

### 5.1 Rust Contracts (`src-tauri/src/spaces/publishing/contracts.rs`)

Exported via `pnpm contracts:generate` into `src/shared/contracts/generated/spaces/`:

- `SocialPlatformId`: `"wechat_official" | "xiaohongshu" | "zhihu" | "juejin" | "csdn" | "weibo" | "x" | "linkedin" | "reddit" | "medium"`
- `PlatformRegion`: `"china" | "international"`
- `PlatformArchetype`: `"long_article" | "visual_cards" | "short_thread"`
- `PublishDeliveryChannel`: `"browser_extension" | "builtin_browser" | "clipboard_and_open"`
- `PublishDispatchStatus`: `"draft" | "queued" | "opening_browser" | "waiting_login" | "filling_content" | "uploading_assets" | "ready_to_publish" | "published" | "fallback_copied" | "failed" | "cancelled"`
- `PublishTone`: `"insightful" | "conversational" | "analytical" | "storytelling" | "technical"`
- `PublishLength`: `"concise" | "standard" | "deep"`
- `PublishSourceItem`: `{ nodeId, spaceId, kind, title, ownText, quotedExcerpts, citations, assets, linkedNodes, isPrivateSource }`
- `PublishSourceAsset`: `{ assetId, nodeId, fileName, mimeType, width, height, byteSize, assetPath, kind: "image" | "chart" | "cover" | "rendered_card" }`
- `PublishThreadSegment`: `{ id, text, assetIds }`
- `PublishCitationItem`: `{ label, url, sourceNodeId, quotedText? }`
- `PublishDispatchPayload`: `{ title, subtitle?, digest?, bodyMarkdown, bodyHtml, plainText, threadItems, tags, citations, themeId?, coverAssetId?, subreddit?, assetIds }`
- `PublishRecord`: persistent record with `id`, `spaceId`, `platformId`, `deliveryChannel`, `status`, `payload`, `externalUrl?`, `errorMessage?`, `sources: PublishRecordSource[]`, `createdAt`, `updatedAt`, `publishedAt?`.
- `PublishJobUpdate` event (`tauriEvents.publishJobUpdated = "spaces:publish-job-updated"`): live progress updates from extension or built-in window.
- `PublishCompanionStatus`: `{ gatewayRunning, gatewayPort?, extensionConnected, lastHeartbeatAt?, activeClientName? }`.

### 5.2 AI Streaming Contract (`src-tauri/crates/ai/src/tasks/publishing/`)

Exposed as `plugin:ai|prepare_social_post_stream`:

- Request: `SocialPostGenerationRequest { target, platformId, platformGuide, tone, length, audience?, targetLanguage, includeCitations, customInstruction?, previousDraft?, sources: Vec<SocialPostSourceFragment> }`
- Each `SocialPostSourceFragment` explicitly separates `authorKind: "user_note" | "quoted_source" | "linked_evidence"` and `citations: Vec<SocialPostSourceCitation>` so the system prompt strictly enforces:
  1. Never invent citations, statistics, URLs, or quotes not present in `sources`.
  2. Clearly preserve attribution when referencing `quoted_source` material vs the user's own synthesis (`user_note`).
  3. Match target platform conventions (title/body/digest for long articles; 20-char hook + slide outline + hashtags for Xiaohongshu; weighted 280-char Thread items for X; professional spacing for LinkedIn; discussion framing for Reddit).

### 5.3 Append-Only SQLite Migration (`src-tauri/crates/spaces-db/migrations/0020_social_publishing.sql`)

```sql
CREATE TABLE IF NOT EXISTS spaces_publish_records (
    id TEXT PRIMARY KEY NOT NULL,
    space_id TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    delivery_channel TEXT NOT NULL,
    status TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    digest TEXT NOT NULL DEFAULT '',
    body_markdown TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL,
    external_url TEXT,
    error_message TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER,
    FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_space_created
    ON spaces_publish_records (space_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_records_platform
    ON spaces_publish_records (space_id, platform_id, created_at DESC);

CREATE TABLE IF NOT EXISTS spaces_publish_record_sources (
    record_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    source_kind TEXT NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    included_evidence INTEGER NOT NULL DEFAULT 0,
    included_assets INTEGER NOT NULL DEFAULT 0,
    included_citations INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (record_id, node_id),
    FOREIGN KEY (record_id) REFERENCES spaces_publish_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_publish_record_sources_node
    ON spaces_publish_record_sources (node_id, record_id);
```

Migration upgrade coverage will be added to `src-tauri/src/spaces/tests/db_upgrades.rs`.

---

## 6. Formatting, Visual Card & Constraint Engines

All pure TypeScript modules under `src/features/spaces/publishing/` (strictly unit-tested with Vitest, zero DOM/Tauri coupling where pure):

### 6.1 Platform Registry (`platforms/catalog.ts`)

Canonical metadata table for all 10 platforms:

- Region (`china` / `international`), archetype (`long_article` / `visual_cards` / `short_thread`), compose URL, web intent URL (where supported, e.g. X/LinkedIn/Reddit), title limit, body limit, weighted character counter (CJK=2 for X/Weibo, URL=23 for X), max tags, max images, recommended aspect ratios, max image bytes, supported rich format (`inline_html` / `markdown` / `plain_text`).

### 6.2 Rich Typography & Theme Engine (`formatting/rich-html-renderer.ts` + `formatting/themes.ts`)

- Uses existing `markdown-it` + `shiki` + `katex` + `dompurify`.
- Produces **WeChat-compatible inline-CSS HTML** (every tag carries explicit inline styles, `<section>` wrapper, zero external stylesheet dependencies, safe list & blockquote nesting, `shiki` inline-colored `<pre><code>` blocks, optional styled attribution/citation footer).
- Ships 4 curated themes:
  1. `editorial-minimal` (clean high-contrast editorial serif/sans)
  2. `tech-indigo` (crisp developer/engineering aesthetic for Juejin/CSDN/WeChat tech)
  3. `warm-paper` (warm literary reading layout)
  4. `graphite-mono` (minimal monochrome report layout)
- Platform-specific serializers derive cleanly from the same canonical Markdown + theme:
  - `wechat_official`: full inline-CSS HTML + image placeholders/staged URLs.
  - `zhihu` / `medium`: clean semantic HTML (headings, blockquotes, code, lists, links).
  - `juejin` / `csdn` / `reddit`: normalized Markdown with platform-safe code fences & attribution footer.

### 6.3 Visual Knowledge Card Renderer (`cards/card-canvas-renderer.ts` + `cards/card-templates.ts`)

- Converts structured slides (cover slide, key-point slides, quote slide, citation/outro slide) into crisp offscreen HTML5 Canvas PNGs (`1080×1440` 3:4 for Xiaohongshu, `1080×1350` 4:5, or `1600×900` 16:9 for X/LinkedIn).
- 4 curated visual card styles (`minimal-paper`, `editorial-bold`, `knowledge-grid`, `dark-slate`) with clean typography, slide numbering (`01 / 05`), callout badges, and optional source attribution footer.
- Exports PNG bytes directly to Rust via `stage_publish_asset` so rendered cards become first-class staged assets uploadable by the browser extension and exportable in asset bundles.

### 6.4 Constraint & Asset Validator (`platforms/constraints.ts`)

Computes deterministic, real-time `PublishConstraintWarning[]` (severity: `error` | `warning`):

- Title / body / thread segment overflow (with platform-specific weighted counting).
- Image count overflow, aspect ratio mismatch (e.g. non-3:4/4:5/1:1 on Xiaohongshu), resolution too small, file size overflow.
- Unsupported formatting warnings (e.g. HTML tables on X/Weibo, raw LaTeX on WeChat without SVG/image conversion).
- Privacy alert if an attachment is marked local/private or linked evidence was toggled on.

---

## 7. Single-Source Browser Auto-Fill Engine & Delivery Channels

### 7.1 Shared Platform DOM Adapter Engine (`browser-extensions/knovum-publish/src/adapters/`)

To uphold strict DRY, all 10 platform DOM adapters live in ONE canonical TypeScript codebase and are compiled by `scripts/build-publish-extension.mjs` (using existing `esbuild` from `node_modules`) into two outputs:

1. `browser-extensions/knovum-publish/dist/` — Loadable Chrome / Edge / Arc / Brave **MV3 Extension** (`manifest.json`, `background.js`, `popup.html`, `popup.js`, `adapter-runner.js`).
2. `src-tauri/resources/publish-adapter-runtime.js` — Embedded runtime injected into Knovum's **Built-in Publish Browser Window** fallback.

Every adapter implements one clean SOLID interface (`PlatformDomAdapter`):

- `platformId`: `SocialPlatformId`
- `resolveComposeUrl(payload, currentUrl?)`: builds exact target compose URL (e.g., extracts WeChat `token=...` when already logged in on `mp.weixin.qq.com`; inserts `r/{subreddit}` for Reddit).
- `detectLoginRequired(doc, url)`: detects login wall / QR screen so the runner pauses in `waiting_login` and automatically resumes the moment login completes (observing URL/DOM change without polling spam).
- `fillComposer(ctx, payload, files)`: uses shared framework-aware DOM primitives (`dom-primitives.ts`):
  - Native value setter + React/Vue `input`/`change` event dispatch for controlled inputs.
  - Rich `ClipboardEvent("paste")` HTML injection for ProseMirror / UEditor / Draft.js / Lexical / Medium editors (preserves inline CSS on WeChat & rich formatting on Zhihu/Medium/X).
  - CodeMirror / ByteMD direct text insertion for Juejin & CSDN.
  - Multi-tweet loop for X Threads (`addButton` → fill segment → attach segment images).
  - `DataTransfer` + `input[type="file"]` injection for uploading staged PNG cards and images across Xiaohongshu, X, Weibo, LinkedIn, Reddit, and WeChat cover/image uploaders.
  - **Hard invariant**: adapters NEVER click any Publish/Submit/Send button. They scroll/highlight the final confirmation area and report `ready_to_publish`!
  - If any selector misses due to upstream platform UI changes, the adapter reports `fallback_copied` with a clear field-level diagnostic, and the runner writes the formatted HTML/Markdown to clipboard so the user can still finish in one `Cmd+V`.

### 7.2 Chrome / Edge MV3 Extension ↔ Knovum Local Gateway Protocol

Reuses Knovum's existing `local_gateway` security model (100% consistent, zero duplicate auth):

- Extension pairs once using the existing 6-digit pairing challenge in **Settings → Integrations → Local Gateway** (or directly from the Publishing Studio's "Connect Browser Extension" popover!).
- Extension stores `{ gatewayUrl, token }` in `chrome.storage.local` (never touches website passwords or cookies).
- Background Service Worker maintains a lightweight heartbeat (`POST /api/v1/publish/heartbeat`) and long-polls `GET /api/v1/publish/pending?waitMs=25000` (cleanly compatible with MV3 alarms/keepalive while Knovum is open).
- On receiving a queued job:
  1. Opens a new tab in the user's own browser at the platform's compose URL (focuses tab or opens group of tabs for multi-platform batch dispatch!).
  2. Fetches approved staged image/card binaries from `GET /api/v1/publish/jobs/{jobId}/assets/{assetId}`.
  3. Executes `chrome.scripting.executeScript` with `adapter-runner.js` + job payload + fetched asset blobs.
  4. Streams status milestones back to `POST /api/v1/publish/jobs/{jobId}/report` (`opening_browser` → `waiting_login` → `filling_content` → `uploading_assets` → `ready_to_publish`).
  5. Optional page observer watches if the user clicks Publish and navigates to a published post URL, offering/recording the captured `externalUrl` in Knovum's publish history!

### 7.3 Built-in Publish Browser Window Fallback

- Owned by `src-tauri/src/spaces/publishing/browser_window.rs` (mirrors `spaces/reader_webview/mod.rs`).
- Uses `WebviewWindowBuilder` with per-platform persistent storage (`data_store_identifier` on macOS, `data_directory` on Windows/Linux).
- Injects `publish-adapter-runtime.js` + job payload + staged asset data URLs via initialization/eval bridge.
- Allows users who haven't installed the Chrome extension yet to experience the exact same auto-fill workflow immediately.

---

## 8. User Interface & UX Design (`DESIGN.md` Compliant)

- **Canvas Entry Points**:
  - `SpaceCanvasNodeAccessActions.vue` (single node, image, section, multi-selection): adds a crisp `Publish` icon button (`Send` icon from `@lucide/vue`) alongside Inspect/Reader and Export.
  - Also adds a subtle published indicator / history trigger in the node Inspector so users can trace where a node has been published.
- **Publishing Studio (`SpacePublishWorkbench.vue`)**:
  - Mounted lazily via `defineAsyncComponent` inside `SpaceView.vue` as a full-workspace overlay (`bg-surface-canvas`, calm hairline `border-stroke-divider` splits, strictly adhering to `DESIGN.md` tokens and component primitives `UiButton`, `UiSelect`, `UiSegmentedTabs`, `UiDialog`, `UiSeparator`).
  - **Top Toolbar**: Title, active channel pill (showing `Browser Extension Connected` green dot or `Connect Browser` setup CTA), History toggle, Close.
  - **Left Column (`280px`)**:
    - Source Nodes deck (ordered via `usePointerDrag`, add related nodes picker, per-source privacy/content toggles).
    - Destination Platforms checklist grouped by **China** and **International** (multi-select for batch dispatch).
  - **Center Column (flex-1)**:
    - Selected platform tab bar (when multiple platforms are checked, switch seamlessly between them).
    - Collapsible AI Drafting bar (Tone, Length, Audience, Language, Include Citations, Custom Instruction, Generate Current / Generate All).
    - Platform-specific composer (Long-Article Markdown + Theme picker / Xiaohongshu Card Deck Composer / X Thread Composer) + live constraint warnings.
  - **Right Column (`380px–420px`)**:
    - High-fidelity platform preview frame (`DOMPurify`-sanitized HTML / interactive card carousel / X thread preview) with quick "Copy Formatted" & "Export Bundle" utility actions.
    - Explicit **Outbound Privacy Review & Dispatch** footer: lists exact nodes, citations, and images leaving local storage, channel picker (`My Browser` / `Built-in Window` / `Copy & Open`), and single primary committing button (`bg-surface-inverse text-fg-inverse`).
  - **Live Dispatch & History Drawer/Tab**:
    - Live per-platform step checklist when dispatching to 1..N platforms, with quick actions: _Focus Tab_, _Copy Formatted Fallback_, _Mark Published + Save URL_, _Jump to Source Node_.
- **11-Locale i18n**:
  - Dedicated `src/locales/<locale>/spaces/publishing.json` namespace across all 11 locales (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `de`, `es`, `pt-BR`, `it`, `ru`).

---

## 9. Verification & Quality Gates

Every single layer must pass Knovum's automated verification suite cleanly:

1. **Cross-language contracts**: `pnpm contracts:generate && pnpm check:contracts`
2. **Frontend audit, naming, design tokens, line budgets, DRY**:
   - `node scripts/checks/frontend-audit.mjs`
   - `pnpm check:design`
   - `pnpm exec depcruise --config .dependency-cruiser.cjs src`
   - `pnpm exec knip`
   - `pnpm exec jscpd src --min-lines 6 --min-tokens 80 --threshold 1`
   - `pnpm lint && pnpm format -- --check` (via `oxfmt . --check`)
   - `pnpm typecheck`
   - `pnpm exec vitest run` (unit tests for all 10 platform constraints, rich-HTML theme renderer, Xiaohongshu card builder, X thread splitter, source curation/privacy defaults, workbench components, and `locale-completeness.test.ts`)
3. **Browser extension build & unit tests**:
   - `node scripts/build-publish-extension.mjs` + unit tests for all 10 platform DOM adapters under jsdom/happy-dom (verifying title/body/HTML/thread/image injection, login detection, and hard invariant that Publish button is NEVER clicked!).
4. **Rust backend & SQLite**:
   - `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check`
   - `cargo clippy --manifest-path src-tauri/Cargo.toml --workspace --exclude knovum-inference-worker --all-targets -- -D warnings`
   - `cargo test --manifest-path src-tauri/Cargo.toml --workspace --exclude knovum-inference-worker --lib --bins --tests` (including `architecture_tests`, `db_upgrades`, `publishing` repository/source/dispatch tests, `local_gateway` publish bridge auth/origin/asset-isolation tests, and `knovum_ai` social post prompt/stream tests).
5. **Full pre-merge gate**: `pnpm check`
