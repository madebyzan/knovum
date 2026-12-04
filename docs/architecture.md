# Architecture

This document owns source dependency direction and code ownership. Runtime topology belongs to
[system-architecture.md](system-architecture.md), product behavior to [spaces.md](spaces.md), local
model policy to [local-models.md](local-models.md), interface behavior to
[ui-system.md](ui-system.md), and path and identifier rules to
[naming-conventions.md](naming-conventions.md).

## Dependency direction

```text
main.ts / KnovumApp.vue    composition root
        |
        +--> app/          application composition and app-wide policy
        |     +--> features/*
        |     +--> foundation/*
        |     +--> shared/*
        |
        +--> shell/        stable desktop workspace chrome
        |     +--> foundation/*
        |     +--> shared/*
        |
        +--> features/*    product capabilities
        |     +--> foundation/*
        |     +--> shared/*
        |
        +--> foundation/*  cross-cutting product infrastructure
              +--> shared/*

shared/* -----------------> shared/* only
```

Features do not import other features, `app/`, or `shell/`. `shared/` is neutral and cannot import
product owners. Application composition may connect isolated capabilities through explicit props,
contracts, and injected operations; it must not create a global registry that bypasses ownership.

`dependency-cruiser` enforces the frontend graph and presentation boundaries. Oxlint owns source
quality and restricted imports; it is not a dependency-graph engine.

The Spaces core/presentation and Konva composition rules exempt tests in capability-owned
`__tests__/` directories. Production code cannot import tests. Moving a test beside its owner does
not grant production code access to presentation or adapter internals.

## Rust inference boundary

The Cargo workspace contains the Tauri host, `inference-contracts`, `inference-worker` and the
project-owned compiled library crates. `tools/contract-exporter` is the developer-only entry for
wire generation. Export definitions stay in `src-tauri/src/contract_codegen` beside the Rust contracts,
where they can access feature-private Rust types. The host package owns only the `knovum` product binary so Cargo discovery cannot
add developer executables to the application bundle. The neutral
contracts crate depends on serialization/schema tooling only. Cargo also owns `inference-libraries`
and `media-libraries`, whose CMake builds expose install metadata to the host. The worker imports those contracts and
maintained execution libraries; it never imports the host or feature storage. The host imports the
contracts and manages the private process. Engine-specific adapters remain inside the worker.
CMake build definitions belong to their Cargo owner, and Agent build definitions to its single uv
project. `scripts/desktop` coordinates vendor commands and verifies final artifacts; it owns no
dependency solver, interpreter installer or independent build cache. Model measurements remain
validation evidence rather than a second tool subsystem. Python source and generated Python contracts belong
exclusively to the retained Deep Agent.

## Ownership

- `app/` owns the router, application-wide policy, workspace-session wiring, diagnostics, bootstrap
  orchestration, and composition between otherwise isolated owners.
- `foundation/` owns cross-cutting infrastructure used by several product capabilities:
  application commands, desktop OS/WebView wrappers (`foundation/desktop/`), typed IPC
  (`foundation/ipc/`), typed error decoding (`foundation/errors/`), i18n runtime, preferences,
  secrets, cross-feature AI readiness/selection/routing contracts (provider connections and token
  usage live in `features/settings/ai/`), read-only extension availability queries, generic Run
  observation (`foundation/runs/`), runtime-resource presentation, and the Task Center bridge.
  Single-feature helpers and UI belong in their owning feature, never in `foundation/`.
- `shell/` owns stable desktop workbench chrome: workspace layout, sidebar, inspector, command
  surface, Task Center, and application/feature error boundaries.
- `features/<name>/` owns one product capability (`spaces`, `voices`, `settings`, `extensions`,
  `dictation`) and its presentation, state, operations, validation, and persistence adapters.
- `shared/contracts/` owns stable neutral contracts with several consumers, including the single
  generated Rust-to-TypeScript wire root `shared/contracts/generated/<domain>/`.
- `shared/ui/` owns durable Knovum visual compositions (Reka remains the primitive behavior owner);
  `shared/rich-content/` owns Markdown, Mermaid, and rich-image-group rendering separately from UI
  primitives.
- `src-tauri/src/desktop/` owns desktop lifecycle, window activation, system previews, and signed
  application updates (`plugin:desktop|*`). Lifecycle remains correct while the WebView is hidden
  or unavailable. `desktop/tasks/contracts.rs` defines the neutral task projections consumed by
  desktop presentation.
- `src-tauri/src/app/` composes plugins, resource facts with AI policy, cross-capability hooks,
  process shutdown, and producer task observation. Desktop task presentation consumes neutral
  snapshots and does not open feature databases or enumerate their work.
- `src-tauri/src/foundation/` is the strict L0 leaf owning independent primitives with zero peer
  imports: typed `app_error::AppErrorCode`, `maintenance_gate` (readiness/lock inversion breaking
  all `backup <-> storage` cycles), `system_font`, `platform_dir`, `loopback_mcp` (generic loopback
  HTTP security transport), `tauri_commands` (single command-ACL declaration), `tauri_events`
  (`knovum://<domain>/<event>` registry), `blocking`, `clock`, `http`, `job_registry`,
  `public_network`, `archive_path`, `subprocess`, and `utf16`. Concrete `sqlite`, `preferences`,
  and `secrets` owners stay at L1 and await `foundation::maintenance_gate` without importing
  `backup/`.
- `src-tauri/src/foundation/job_registry/` owns job leases and atomic maintenance admission. Engines expose
  reservations for their own registries; `backup/admission.rs` holds them while composing
  reconciliation, durable checks and restart scheduling. Resource preparation retains its own
  registry because it also owns completed task snapshots.

## Rust L0–L5 layering and cycle-prevention rules

`src-tauri/src/` is a strict acyclic DAG enforced mechanically by `src-tauri/src/architecture_tests.rs`
(Tarjan SCC max size == 1):

```text
L5  app/               composition root, plugin registration, task projection, process shutdown
     |
L4  desktop/, backup/  OS shell (window, tray, updater), whole-app backup/restore orchestrator
     |
L3  spaces/, voices/,  product capabilities (`voices -> spaces` unidirectional; zero reverse edges)
    dictation/
     |
L2  ai/, documents/,   reusable engines (`documents/markdown_media`, `documents/extraction/coverage`,
    external_agents/,  `media/{dsp,mixing,muxing,wav}`, `local_resources/manifest.rs`, `images/`,
    extensions/,       `agent_runtime/`). Never import L3–L5 (`spaces`, `voices`, `desktop`, `backup`, `app`).
    local_resources/,
    media/, images/,
    agent_runtime/
     |
L1  sqlite.rs, secrets/, preferences/, file_inspection/, web_capture/, object_storage/
     |
L0  foundation/        strict leaf: zero `crate::` imports to any peer module
```

Preventing architectural drift in Rust relies on four structural rules:

- **Break cycles by extracting L0 primitives or inverting via hooks, never by adding upward imports.**
  Storage and engine modules depend on `foundation::maintenance_gate`, `foundation::system_font`,
  `foundation::platform_dir`, and `foundation::loopback_mcp`; L4/L5 wires concrete handlers at startup.
- **Import `knovum_inference_contracts` directly.** `local_resources`, `media`, `images`, `voices`,
  and `spaces` depend on `knovum_inference_contracts` directly rather than through re-exports in `ai/`.
- **Keep run recovery policy-driven.** `spaces/runs/scheduler/` reads the persisted `recovery_policy`
  column and invokes `SchedulerHooks`; it never hardcodes feature workflow IDs or table names.
- **Keep `#[tauri::command]` handlers thin (≤ 40 lines).** IPC handlers parse input, delegate to
  testable domain operations, and return `AppResult<T>`; every registered command is declared once in
  `foundation/tauri_commands.rs` or `spaces/command_registry/declarations.rs` and verified against
  `src-tauri/capabilities/*.json`.

## Extension registries and anti-fragmentation rules

To avoid shotgun surgery and cyclic UI hubs when adding models, AI providers, or content kinds,
extend declarative descriptors and registries instead of adding multi-file `match` or `v-if` trees:

- **Local models:** declare metadata, capability, and qualification in `src-tauri/src/local_resources/manifest.rs`
  and `src-tauri/src/local_resources/manifest_extra.rs` (`LocalModelManifest`) alongside speech bounds in
  `src-tauri/crates/inference-contracts/src/speech_limits.rs`.
- **AI providers:** declare provider capability flags on `ProviderDescriptor` in
  `src-tauri/src/ai/providers/descriptors.rs`.
- **Frontend content kinds, reading surfaces, and canvas contributions:** extend
  `src/features/spaces/model/content-kind-registry.ts`,
  `src/features/spaces/reading/presentation/reading-surface-registry.ts`, and
  `src/features/spaces/canvas/host/canvas-node-renderer-registry.ts` (registered once in
  `src/features/spaces/workspace/register-canvas-contributions.ts`).
- **Keep `foundation/` and `shared/` lean:** promote code to `foundation/` only when 2+ isolated
  features consume it or when it owns the sole OS/WebView boundary (`foundation/desktop/`,
  `foundation/ipc/`, `foundation/secrets/`). Demote single-feature helpers back into their owning
  feature. Keep `src/locales/` separate from runtime code in `src/foundation/i18n/`.

Application routes and the remembered workspace destination belong to `app/`. The shell receives
workspace visibility and emits navigation intent; feature views receive explicit navigation
operations from application composition. Neither shell nor foundation chooses product route names.
Locale namespaces follow capability ownership. AI translation targets belong to `ai.languages`;
display-language choices belong to `settings.appearance.options.language`. Application update
wording belongs to `updates` across the settings page, notifications and Task Center; close/save
failures belong to `errors.windowClose`. Shared image/video transformations belong to
`spaces.media.transform`, while plugin package selection belongs to `extensions.plugins.source`.
Settings navigation metadata may reference destination titles owned by another capability.
AI settings messages separate provider connections, model definitions, local models and shared
editor confirmations under `settings/ai/`. Shared settings API-key controls belong to
`settings.credentials`, and the archive settings view belongs to `settings.archivedSpaces`.
`extensions.endpoint` owns the endpoint contract's shared fields; connector definitions and
connection instances retain their own entity-specific confirmations and conflict messages.
`spaces.media.imageComments` owns annotations, and `spaces.speech.preview` owns audition controls
shared by voices and projects. Neutral actions and search empty states belong to `common`.
Workspace command composables receive explicit shell presentation operations during shell setup;
they do not resolve descendant providers from the application root. The application router prepares navigation
without closing retained editors; the resident view owns all-session window-close commits.

Directories express stable ownership, not temporary implementation stages. Start a capability flat
and split it only when distinct responsibilities exist. Once split, move its implementation under
the owner instead of retaining prefixed siblings.

Related implementation, UI, resources and focused tests live under their capability. This follows
the feature-area organization and colocation principles in the
[Angular style guide](https://angular.dev/style-guide), without adopting Angular-specific APIs or
file names. UI directories describe a local responsibility, not a second feature hierarchy.
There is no feature-wide component warehouse or parallel Spaces presentation tree.

| Owner                      | Source organization                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spaces capability          | `<capability>/` holds operations and state; `<capability>/presentation/` holds its view components and UI projections. `spaces/` enforces a strict 5-layer DAG (`L0 model/ai/credentials` ← `L1 engines` ← `L2 session & canvas host` ← `L3 slices` ← `L4 workbench/workspace`).                                                     |
| Spaces session & workspace | `session/` owns the Pinia Space store, workbench tabs, editor session adapters, persistence/protection primitives and shared workbench chrome; `workspace/` composes top-level views, sidebar, library and contribution registration.                                                                                                |
| Spaces canvas              | `canvas/core/` is strictly headless, `canvas/host/` owns shared canvas primitives and operation gates, `canvas/engine-konva/` and `video-editing/stage/` are the only approved Konva adapters, `canvas/minimap/` owns the minimap, and `canvas/workbench/` composes canvas chrome, creation menu, selection controls and node views. |
| Voices                     | `features/voices/` and Rust plugin `src-tauri/src/voices/` (`plugin:voices\|*`) own the global voice library, profiles, presets, previews and candidate auditioning.                                                                                                                                                                 |
| Settings AI                | `settings/ai/` composes AI settings; `connections/` owns providers, credentials and logos, `models/` owns definitions and routing, and `local-models/` owns installation controls.                                                                                                                                                   |
| Other settings             | `external-agents/`, `backup/`, `archives/`, `appearance/`, `notifications/`, `usage/` and `about/` own their panes. `navigation/` owns pane registration and leave coordination.                                                                                                                                                     |
| Shared settings controls   | `settings/presentation/` holds only controls reused by settings capabilities.                                                                                                                                                                                                                                                        |
| Extensions                 | `plugins/`, `skills/`, `mcp-servers/` and `integrations/` own their UI and operations; `navigation/` owns destination and leave behavior.                                                                                                                                                                                            |
| Shell                      | `layout/` owns workbench geometry and containers; `commands/` owns the palette and shortcut UI; `tasks/` owns Task Center UI. Root files compose them or define application error/startup surfaces.                                                                                                                                  |
| I18n                       | `src/locales/` holds the registry, dynamic-key declarations and translation resources. Locale namespaces continue to identify their semantic capability.                                                                                                                                                                             |

Focused tests live in the owning capability's `__tests__/`; tests exercising several capabilities
stay at their nearest common owner. Shared fixtures remain in that owner's `__tests__/support/`.
Vitest's existing `src/**/*.test.ts` discovery includes both, with no extra test registry.
Global style tokens stay in `src/styles/`; Space-wide visual tokens stay in
`features/spaces/space-tokens.css` rather than under one capability's UI.

Rust SQLite baselines stay with their persistence owner: `spaces/db/migrations/`,
`extensions/migrations/`, `ai/usage/migrations/` and `secrets/migrations/` under
`src-tauri/src/`. Moving a baseline does not change its version, SQL or checksum.
`foundation/tauri_commands.rs` and `spaces/command_registry/declarations.rs` own the single command
declaration consumed by Tauri ACL generation (`build.rs`), runtime handlers, and generated
`TauriCommandName` contracts (`src/shared/contracts/generated/core/tauri-commands.ts`). Platform-specific
modules, including unsupported platform rejection, stay within their capability rather than at the host root.

Do not create catch-all feature directories such as `application`, `domain`, `infrastructure`,
`services`, `utils`, `helpers`, `composables`, `common`, `misc`, or `platform`. A feature's
`session/` directory is reserved for its Pinia composition root and cross-capability actions;
business policy remains with the capability that owns it. `model/` holds shared pure models and
invariants within one owner, `schema/` holds executable structural validation, and `contracts/`
holds explicit implementation boundaries or generated wire types. These names do not create an
independent domain layer.

Direct imports preserve the real owner. Barrel files, rename-only wrappers, and generic type
containers do not create architecture boundaries. Use Vue, Reka, VueUse, TanStack, official Tauri
plugins, and other selected vendor APIs directly unless a local boundary owns Knovum policy,
validation, security, domain translation, or real multi-API orchestration.

Business consumers obtain Router, Pinia stores, vue-i18n and TanStack Query at their owning entry point;
do not relay whole framework instances through business composables. Composables encapsulate reactive
state and effects; injection and lifecycle APIs run synchronously during component setup. Ordinary
business functions may use the installed Pinia context or owning application instances. Pure model
functions receive data and labels. Keep store initialization and other effects out of computed getters.
Async operations retain the dependencies obtained at entry; once a business target is chosen, capture
its ID and data before later awaits and retain them in internal callbacks. Composition and lifecycle
entry points may receive explicit framework contexts to install, bootstrap or restore the application.
Business inputs, pure model data and cross-owner operations remain explicit contracts. Store
construction receives its own state and actions rather than recursively resolving itself.

Use `cloneDeep` from the existing `es-toolkit` dependency for independent editable copies of
repository-owned data, including Vue reactive data. Do not add a clone wrapper or use serialization
as cloning. Built-in `structuredClone` remains appropriate when platform structured-clone semantics
are the actual requirement. Validation remains the responsibility of the owning boundary.

## Capability boundaries

### Spaces

Spaces is the product bounded context, and `Space` is its aggregate root. The Inbox is the system
Space. The Spaces Browser is application navigation rather than a second domain model. Source paths,
database tables, commands, types, and UI use `spaces` for the bounded context and `space` for one
aggregate; aliases and dual command registrations are forbidden.

Renderer `session/workbench-tab.ts` owns one tab identity per opened thing — a Space canvas, a
document or a video — plus the pure ordering policy: a new tab opens directly right of the active
tab and existing order is never rearranged. `session/workbench-tab-state.ts` holds the single
ordered tab list and the single active tab; the active Space, the open editor tabs, the permanent
Inbox tab and the readonly `session/space-surface.ts` projection all derive from them, so no
parallel per-Space selection exists. `session/workbench-navigation-actions.ts` owns open,
activate, reopen and history intents, `session/workbench-close-actions.ts` owns close and discard
intents, `session/space-session-actions.ts` loads one Space session so a caller can apply it
together with its tab activation inside one transition, and `session/workbench-restore-actions.ts`
reopens the saved strip at launch, loading every Space it references before applying them in one
transition. Opening a tab loads a work surface and commits the outgoing one, so the strip activates
manually: focus — from the secondary button that opens the tab menu or from roving arrow keys — only
moves, and the primary button, Enter or Space opens the focused tab.
`session/editor-sessions.ts` defines the typed `EditorSessionAdapter` boundary that document and video
owners register at startup (`workspace/register-canvas-contributions.ts`). Document drafts belong to
`document-editing/document-session-store.ts`; video project/history state belongs to
`video-editing/video-session-store.ts`. Retained presentation keeps document vendor
instances alive and mounts heavy video media only while active. A view whose root element is handed
to a vendor that re-parents it outside the Vue tree — the Tiptap bubble menu is the one case — is
mounted for the lifetime of that vendor instance and never toggled by surface visibility; the vendor
owns its own visibility, derived from editability.
`session/editor-resource-protection.ts` projects open tabs into neutral Space/node identities and
checks affected subtrees for product availability. No editor lock is persisted. Structural mutation
and history IPC pass those identities to `structure/editor_protection/mod.rs`, which captures live
ownership and validates it again before transaction commit. This one transaction invariant covers
normal deletion, transfer and cross-Space history; UI availability is only its presentation.
Mutation admission prevents opening a tab during an in-flight change. Closing tabs continues to use
scoped participant decisions; destructive resource operations never implicitly close editor tabs.

`session/session-participants.ts` owns scoped, ordered content/layout/persistence preparation.
Navigation commits documents and non-tab editors without closing retained video sessions; close
preparation targets one tab, one or more Spaces, or all editor owners. Draft discards and resource
release occur only after the whole preparation succeeds. `session/canvas/editor-session.ts` owns canvas
interaction suspension and reads participants without deciding their close policy.

Canvas activity, Outline and the contextual right sidebar derive from the current work surface.
Editor command ports register only for active views; the shell consumes capability availability and
retains layout preferences. Editor writes and long jobs capture their Space/node identity before
awaiting; UI visibility never chooses a persistence target or controls task completion publication.

The Rust boundary is divided by business responsibility:

- `actions/` owns the versioned action contract and catalog; the domain owner validates and commits
  each action.
- `authorization/` owns principals, explicit Space/Application Run scopes, grants, and effect-specific approval.
- `runs/` owns durable runs, steps, attempts, scheduling, recovery, and events. Application voice
  generation shares this engine with Space work and has no implicit Space or Space permissions.
- `conversations/` owns shared conversation history and execution admission; built-in and external
  executors remain separate implementations.
- `knowledge/` owns semantic contracts, provenance, indexing, retrieval, grounding, patches, and
  governance.
- `derivation/` owns use cases that transform pinned Space resources into traceable outputs.
- `nodes/` owns content mutation and node lifecycle. `structure/` owns layout, membership, edit
  history, clipboard, deletion, and structural integrity. Disposable camera state is separate.
- `assets/` owns asset authorization, import, references, source separation, and lifecycle; `enrichment/` owns extraction, OCR, visual analysis, and enrichment job scheduling.
- `speech_studio/` owns Space speech projects and rendering pipelines that pin global immutable voice revisions; the global voice library, profiles, presets, and Application voice-candidate commands live in the top-level `voices/` plugin (`plugin:voices|*`).
- `agent_mcp_server/` owns the loopback Space MCP server proxy; `export/` owns resource export formats and execution.
- `queries/` owns read-only projections. `commands/` owns Space mutations without a more specific
  capability owner.
- `package/` owns package validation, snapshots, restore, and failed-import cleanup.
- `agent_artifacts/` owns the per-conversation directories Agents work in — one per Space conversation, deleted with it, holding a directory per kind of Agent: a desktop Agent runtime's working directory, which publication drains every turn, and the built-in Agent's, which keeps its files across turns — and the startup sweep that drops every workspace no conversation of a live Space owns.
- `runs/execution.rs` composes finite Action, captured Workflow and speech step routing and capability-owned terminal maintenance. `run_control/` composes durable Run control with capability interruption. The scheduler receives policy-driven recovery (`recovery_policy`) and concrete lifecycle hooks at startup; it never hardcodes capability workflow IDs.
- `recovery/` owns ordered reconciliation of interrupted Space Runs during bootstrap.

Space agent workspace roots and conversation paths are defined in `spaces/agent_artifacts/workspace`.
`external_agents/artifacts` owns safe artifact collection, output projection and resolution shared by
agent execution consumers. External Agent task workspace initialization belongs to that executor's
lifecycle, rather than AI settings or usage initialization.

`queries/` never mutates durable state or controls execution. `knowledge/` does not depend on
`derivation/`, `assets/`, or `queries/`; governance must remain independent from the operations that
produce resources. `commands/` and `derivation/` may depend on `knowledge/`, indexing, and
infrastructure adapters, but cannot duplicate semantic policy. A command/query split for one
aggregate is intentional, not duplicate behavior. Files are duplicates only when both decide the
same policy, validate the same invariant, translate the same boundary, or own the same side effect.

Within `knowledge/`, `contracts/` holds shared actor, relation and external-source shapes;
`model/` owns canonical semantic revisions and shared document-coverage models, invariants and
projections. Neither owns persistence. `validation/` composes node boundary validation with those
models, while `relations/`, `provenance/` and `events/` own their respective policies. Indexing owns
chunk generation and index operations rather than shared semantic revision rules.
`change_commit/contracts.rs` defines proposed changes; `change_commit/validation/` owns their
structural and database-reference checks before execution.

`spaces/structure/planner/` is private except for the structure-scoped clone, deletion, bounds, and
spatial/tree-policy boundaries consumed by transactions and transfer. Neutral image engines accept
caller-authorized paths; Spaces performs authorization before invocation, and the engine never
imports Spaces.

Each capability's Renderer presentation may compose operations and query contracts, but it never
imports persistence adapters. Canvas geometry and engine state stay in the canvas adapter; rich
content stays in its product presentation owner. Detailed Space behavior, operation effects,
revision semantics, node ownership, and persistence are specified in [spaces.md](spaces.md).

Document editing owns editable drafts and Tiptap sessions in `document-editing/`, sharing the
headless Tiptap schema and HTML renderer in `rich-text/` (with syntax highlighting in
`shared/rich-content/`). Imported-file reading, document coverage, and inspector metadata views
belong to `reading/` (`reading/surfaces/`, `reading/host/info/presentation/`). Video editing owns
both sessions and timeline controls in `video-editing/`. Image editing owns editor controls and
in-canvas image overlays in `image-editing/presentation/`; canvas selection bars and workbench
chrome belong to `canvas/workbench/presentation/`. `outline/presentation/` owns the structure
outline; source peek, citation preview, and quotation views belong to `knowledge/presentation/`.
Konva's internal layers, overlays and palette live in `canvas/engine-konva/rendering/`. They implement the
adapter's rendering contract; they are not the capability's product presentation layer. A Konva node
renders no DOM, so one configuration object describes each node completely: geometry, behavior and
its gesture handlers as `on*` entries. Gestures are never passed as Vue listeners, which the
renderer cannot inherit, and handler identities stay stable so bindings survive configuration
updates.

### Engines and local resources

`documents/`, `media/`, `images/`, `file_inspection/`, `web_capture/`, `desktop/system_preview/`, and
`local_resources/` are independent crate-level capabilities. They do not depend on Spaces or emit
Space domain types. A Space use case authorizes inputs, calls an engine through its typed boundary,
and owns durable publication.

`local_resources/models` owns model identity, installation, and integrity;
`local_resources/tools` owns verified tool installation and bundled executable discovery;
`local_resources/runtimes/inference` verifies the bundled compiled-library inventory;
`agent_runtime/runtime` resolves the editable Agent or verifies its frozen bundled inventory; and
`local_resources/preparation` coordinates preparation and execution leases. `app/resources.rs` may
compose resource removal with consumers that must release an active model, while
`local_resources` remains independent from AI and Spaces. System memory is a resource fact; device eligibility and execution admission remain AI policy. `app/resources.rs` composes catalog facts with that policy for product availability.

Runtime selection, Rust inference and Agent processes, model/device policy, downloads, packaging, and GPU behavior are
specified in [system-architecture.md](system-architecture.md) and
[local-models.md](local-models.md). The WebView never starts Python directly, chooses unverified
resource paths, or publishes engine results to Space storage.

### Rust inference and retained Agent Python

`src-tauri/crates/inference-contracts` owns the strict neutral wire types shared by the host and
private worker, as well as `ImageModelSpec` which serves as the single source of truth for all local
image model preprocessing scaling, standardization, geometry, and output field semantics across
process boundaries. The host imports neutral contracts and compiled-library build metadata, never inference execution APIs.
`inference-worker` owns bounded framing, request admission and independent reader/compute threads;
`embedding`, `images` and `speech` own their capability adapters. Compiled libraries receive only
verified models and request-scoped inputs. Business authorization and publication remain with the
calling host capability. `local_resources` owns model acquisition without a Python process.

`python/` retains only `knovum_agent_runtime` and its generated Agent contracts under the standard
`src/` layout. Agent modules do not import Rust inference implementations. Package `__init__.py`
files do not re-export implementation symbols. Python cannot authorize Space data, create durable
runs, choose replacement models after failures or publish results independently of Rust authority.

### Agents and extensions

Spaces owns conversation history, Space-scoped grants, execution admission, run state, tool ledgers,
and publication receipts. The built-in runtime and desktop-agent protocols remain separate
executors behind that contract.

Rust `extensions/{plugins,skills,connectors,mcp,snapshots}` owns installed extension content,
metadata, authorization, and outbound protocol access and has no dependency on Spaces. Spaces
composes immutable execution snapshots; extension reclamation never queries a Space database.
Extension startup independently retries account credential cleanup after backup readiness. Space
recovery supplies retained snapshot IDs to extension-owned lease reconciliation; the two operations
share the extension content lock without making account cleanup depend on Space recovery.
`features/extensions` owns management UI, while foundation exposes neutral IPC/query contracts.
Settings and Spaces do not import extension business UI. Connector definitions, connection
instances, authorizations, and protocol execution retain distinct identities and owners; MCP
operation does not become service-definition policy. A service is connected once: its authorization
is identified by the connector it belongs to, so connections do not select one and nothing binds
them together after the fact.

The complete agent host, security, and extension runtime contracts belong to
[system-architecture.md](system-architecture.md).

## One source of truth

`app/router.ts` owns the fixed Spaces and Settings routes.
`features/spaces/use-spaces-workspace.ts` exposes the single composition contract for Spaces-owned
shell surfaces and commands. Knovum is one knowledge-space product, not a container for peer apps.

`AppCommand` is the single source of truth for command-palette entries and application-local
shortcuts. Native menus emit the same command IDs rather than implementing actions again.

`file_inspection/classification` is the authority for imported-resource classification. Import,
inspection, and preview eligibility consume its typed result instead of maintaining extension lists
or inferring categories from persisted node-kind strings.

Each in-memory Rust job family uses a typed registry over the crate-private `job_registry`
lifecycle primitive. Long-lived sessions, singleton engines, credentials, and serialization locks
are state owners rather than jobs and do not use that primitive.
Durable Action handlers receive the Run Attempt's cancellation token through execution and
publication. They do not register another job identity or dispatch cancellation by Action kind.

## State and persistence ownership

- Component-local refs own local visual state.
- Pinia owns cross-view session state.
- TanStack Vue Query owns async/IPC query cache.
- Tauri Store owns durable non-secret preferences through the strict current v1 schema.
- Feature-owned SQLite databases own structured local product data and indexes.
- The foundation-owned `secrets.db` owns credentials and tokens.
- A feature-owned Rust implementation owns long work and projects progress through Tauri Channels
  and the shared Task Center bridge.

Composable APIs expose their owned state as refs and computed refs, with explicit operations.
Consumers directly destructure plain composable returns or consistently use a coherent aggregate
object, including when passing it as an input contract; do not retain parallel member aliases. Pinia and reactive objects require `storeToRefs`
or `toRefs` when destructuring state. Forward existing refs directly rather than wrapping them in
identity computed getters. Writable model refs are explicit input/output contracts, not copies of
a second state.

Use callbacks for reactive input getters, injected operations or policies, and real event or lifecycle
contracts. Operation results return through their promises; presentation owns the resulting visual
changes. Do not inject callbacks or writable error refs merely to mirror composable state into a
caller, and do not replace that coupling with watcher-based state copies. The operation owner exposes
its error; a composition owner derives combined errors when several operations feed one view.

Do not mirror one state across stores without an explicit synchronization design. Presentation emits
intents; the owning capability validates, commits, and projects results.

Persisted compatibility is a shipped product contract. Store envelopes, SQLite schemas, packages and
internal protocols are versioned, and a change reaches installed data through a forward migration of
that store — not through a compatibility reader beside the old shape, and never by resetting what
somebody already has ([data-ownership.md](data-ownership.md) §Migration policy).

Optional preference fields define absence in the owning schema. Only absence receives that declared
default; malformed values, unknown fields, missing required records, and unsupported versions remain
errors. Reads do not rewrite storage. Normal saves write one complete canonical value through the
serialized Store mutation path. The TypeScript and Rust decoders must agree where both consume the
schema.

The preference defaults are owned by `src-tauri/src/preferences/mod.rs` and exported as `preferenceDefaults` for
the frontend. `backgroundTaskNotifications`, `restorePreviousWorkspace`, `workbench`, and individual workbench layout fields
are optional on disk; absence uses their declared product defaults while existing choices remain
unchanged. The theme, density, text size, and locale remain required. Adding a nonessential preference
must declare its absence semantics in both decoders; removing or changing a field's meaning is a
contract change and must not be hidden behind defaults. Persisted optionality does not make fields
optional in the normalized application state or canonical saved value.

Disposable navigation state uses `localStorage`, so optional session restoration cannot make Store a
bootstrap dependency: `app/workspace-session.ts` keeps the last workspace route and
`workspace/workbench-session.ts` keeps the workbench session (tab strip, active tab, Inspector
primary view, and per-Space view context owned by `workspace/space-view-session.ts`: Group scope,
active Saved View, and Outline disclosures), which names Spaces and nodes but never holds content.
Each value is schema-checked and discarded when invalid; the session is consumed by the one restore
that reads it and skipped when `restorePreviousWorkspace` is disabled. Secrets never enter Store,
`localStorage`, Pinia persistence, feature databases, logs, or query cache.

## IPC and schema ownership

Rust owns serialized request, response, and event types. `ts-rs` exports neutral contracts to
`src/shared/contracts/generated` and feature contracts directly to their owning feature. Foundation
must not import feature implementations to obtain wire types. Use generated request types for IPC
arguments and generated response/event types for wire data; validate consumed wire values before
entering the frontend model.

Expose one command per user or application intent so the WebView cannot compose a second domain
implementation from low-level primitives. Vue components consume capability operations and query
options, never Tauri application-command transport directly. Application composition may invoke
startup operations; the owning capability still owns its command contract.

Frontend model schemas may impose stricter product policy than a serialized DTO. That refinement is
not a second wire protocol. `ts-rs` generates DTOs, not command bindings: capability operations
expose concrete call contracts, and the repository does not maintain a handwritten global command
map or signature parser.

`pnpm contracts:generate` exports Rust contracts and then generates strict Python models. Generated
files are never edited independently. Contract regression tests generate into a temporary directory
and compare committed output. Each schema definition has one owner; independent Renderer schemas
live under the owning capability's `schema/<subject>.ts` layout.

### Error boundary

`app_error::AppError` is the product error envelope `{ code, message }`, and `AppResult<T>` is its
result alias. Codes are explicit snake_case values assigned by the source owner. Plain engine errors
become `operation_failed` while preserving their message. Business policy never derives a code from
message text or converts a classified error back to a string before acting on its code.

Renderer application calls use `foundation/ipc/invoke-command` and
`foundation/errors/app-error`. The boundary preserves an existing `Error` and invoke arguments,
normalizes valid product envelopes, and retains malformed/transport causes. It owns normalization only;
Tauri owns transport, serialization, and Channels. It does not own notifications, caching, retries,
cancellation, or business recovery.

`foundation/errors/error-format` owns user-facing messages and diagnostic formatting. An operation
has one notification owner. Built-in `AggregateError` is reserved for independent failures such as an
operation and failed rollback, with the original failure retained as its cause. Cleanup or Renderer
projection failure must not replace an original failure or undo an already committed result.

## Validation and failure policy

Validate data crossing a trust or persistence boundary: user input, Store/SQLite records,
filesystem and network data, external process results, and IPC payloads. Static registries and
repository-owned invariants do not need defensive runtime checks when the type system already
guarantees them.

Required desktop infrastructure fails explicitly. Expected outcomes such as cancelled dialogs,
denied permissions, unavailable shortcuts, or unsupported taskbar decoration are modeled at their
own boundary. Do not hide required failures behind generic fallbacks, PATH discovery, alternate
models, command aliases, obsolete envelope readers, swallowed errors, or string-prefix recovery.

Knovum targets Tauri desktop. Browser compatibility layers and parallel Web implementations of Rust
domain behavior are forbidden.

## Source layout and checks

Source directories cannot contain a file and sibling directory with the same basename. A file-only
Rust module uses `<name>.rs`; a module with children uses `<name>/mod.rs` and never a sibling
`<name>.rs`. [naming-conventions.md](naming-conventions.md) owns the detailed path, identifier,
suffix, and test-layout rules.

Rust and Python source files are limited to 350 nonblank lines, including generated Python
contracts. TypeScript files and Vue scripts are limited to 250 nonblank, non-comment lines; complete
Vue SFCs are limited to 280 nonblank lines (enforced by `scripts/check-vue-sfc-size.mjs`). Oxlint
complexity is capped at 10. These are ceilings, not targets; split by responsibility. Declarative
schemas, static fixtures, and documentation follow their own contracts.

No source path alias is configured. Relative imports intentionally expose ownership and dependency
direction.

The repository enforces these boundaries through:

- `pnpm check:web`: TypeScript checks, Oxlint, dependency-cruiser,
  frontend tests, Knip, frontend duplication checks, Vue SFC size check, docs-link check, and Oxfmt;
- `pnpm check:rust`: structured capability policy, `src-tauri/src/architecture_tests.rs`, rustfmt, Clippy, Rust tests and Rust duplication checks;
- `pnpm check:python`: Ruff, Mypy and retained Agent/tooling tests;
- `pnpm check`: `pnpm contracts:check` plus `check:web`, `check:rust`, and `check:python`;
- `pnpm contracts:generate`: reproducible Rust-to-TypeScript/Python wire generation;
- `pnpm contracts:check`: regeneration plus committed/untracked drift checks over the generator-owned output list, including the Rust worker schema and retained Agent contracts.

Add or change an owner only with matching dependency rules and focused tests. Do not weaken a gate
to admit a boundary violation; repair the ownership or record a narrow, explicit architectural
exception here.
