# Commands and shortcuts

`AppCommand` is the single command contract consumed by the command palette and shortcut layer.

- Space command composables live in `features/spaces/commands/`. `features/spaces/use-spaces-workspace.ts` exposes their composition contract; Shell supplies presentation operations during setup, and `useI18n` keeps command titles/descriptions reactive to the app locale.
- Window-local shortcuts use `tinykeys` syntax such as `$mod+Shift+P`.
- Commands exposed in the macOS Application Menu set `appMenuShortcut: true`. macOS lets the menu own those accelerators; Windows/Linux bind the same shortcut through tinykeys because no classic application menu bar is installed there.
- The standard editing intents (undo, redo, cut, copy, paste, select all) are resolved by one responder chain, `foundation/commands/editing-responder.ts`, modelled on AppKit's first-responder chain: the intent goes to the most specific thing the user is editing, never to whatever the focused element's type suggests. The chain, in order:
  1. A focused native text field owns every intent, history included.
  2. Focused rich text owns clipboard and Select All through the platform; undo and redo go to the history its editor declared on the editable element with `registerEditorHistory` (every Tiptap editor does so through the `EditingResponder` extension), so they never reach past the text into the canvas.
  3. A selection of read-only text — a chat reply, a label, a modal message — owns copy and cut. A surface that owns editing while focused (the canvas host, marked `data-editing-surface`) keeps the clipboard instead unless the selection lies inside it, so a selection left elsewhere never steals a node copy.
  4. Otherwise the active surface's command that declares `editingIntent` for the intent performs it on the surface's own content (`spaces.*`, `document.*`, `video-edit.*`). At most one registered command may declare each intent.
  5. With no responder the intent does nothing: the page itself is never undone, pasted into or selected as a whole.
- Delivery depends on the platform, the decision never does. On macOS the Edit submenu owns the chords (`⌘Z`, `⇧⌘Z`, `⌘X`, `⌘C`, `⌘V`, `⌘A`), because a WKWebView only receives those actions through a menu key equivalent; each item dispatches a palette-hidden `editing.*` command into the chain, and a platform responder is reached through AppKit's fixed responder selector. On Windows and Linux the WebView receives the chords, so the shortcut layer binds `EDITING_CHORDS` (`foundation/commands/text-editing.ts`, which also maps `Ctrl+Y` to redo) to the same chain and leaves the press untouched when the platform or a rich-text editor's own keymap responds.
- Only the chain binds an editing chord. A command with `editingIntent` shows its `shortcut` for display only; `bindCommandShortcuts` throws for any other command that binds an editing chord, and for a second responder to one intent. `allowInEditable` lets a non-editing command keep working while the user types.
- Native context menus follow the same ownership: `prefersSystemContextMenu` keeps the platform menu for editable targets and for selected text, so the selection can be copied from it.
- The tinykeys binding passes an `ignore` predicate that rejects only composing events, so editable targets are decided per command by the shortcut layer's own guards (`allowInEditable`, bare-key yielding) instead of being dropped before they run. Autorepeat runs no command, but an editing chord the chain claims stays claimed while held.
- Canvas zoom accelerators (`$mod+=`, `$mod+-`, `$mod+0`) stay tinykeys-owned on every platform: the macOS View submenu carries only Fullscreen, so marking them `appMenuShortcut` would leave them unbound on macOS. Each one publishes a typed zoom request that the mounted Canvas applies through its single viewport funnel (`docs/spaces.md`).
- Canvas workbench shortcuts are registered once through `AppCommand` and call the mounted `CanvasEditorPort`; feature-level global key listeners are forbidden. Space/middle-button panning remains local to the focused Konva surface.
- System Preview remains available through its explicit workbench command and does not compete with Space-drag panning.
- Do not add feature-level `window.addEventListener("keydown", ...)`.
- Do not create a second command registry for menus, context menus, or toolbars; adapt those surfaces to command ids.
- `runAppCommand` is the single execution decision for palette, tinykeys, native application-menu and native context-menu entry points. An open modal dialog suppresses commands unless that dialog explicitly lists allowed command ids; closing the command palette completes before its selected command enters the dispatcher.
- Canvas right-click and Shift+F10/Menu-key invocation use a native Tauri Menu composed from the registered `AppCommand` objects. Invoking a menu on an unselected hit target selects that target first, while invoking it inside an existing multi-selection preserves the selection.

On macOS, Settings follows the conventional application submenu and Command Palette is exposed under Navigate; the application menu emits `knovum-run-command` with an existing command id. The Shell resolves that id against the same command list used by the palette. Windows uses the same command ids through WebView shortcuts and keeps desktop integration in Tray/Taskbar rather than adding a classic menu bar.

## Application command namespaces

Every Knovum capability except the updater owns an in-process Tauri plugin, so its commands are
addressed as `plugin:<key>|<command>` and named without a feature prefix. The grammar, the touch
points each namespace requires and the registration review checklist live in
`docs/naming-conventions.md`; Rust/Tauri compilation and review keep those touch points aligned.

## Local resource preparation commands

`plugin:local-resources|prepare_resources` accepts one finite preparation target: transcription, text embedding
or media-import tools. It accepts a job identity and progress Channel, never a download URL
or destination path. `cancel_resource_preparation` releases that request's demand;
`list_resource_preparations` returns active requests and bounded terminal history for the same
Task Center identities after a WebView reload. A disconnected Channel does not cancel installation.
There are no legacy model-install command aliases.

`plugin:spaces|request_media_transcription` accepts a Space and media node identity. Rust resolves
the managed source and current analysis, enqueues the shared durable transcription job, and verifies
the source revision before resource preparation and again before processing. Knowledge
index commands require verified models; the explicit semantic-search and grounded-generation
use cases own resource preparation before indexing. A normal keyword query never downloads models. Search commands carry a job identity; TanStack
query cancellation calls `cancel_knowledge_search`, which cancels queued work and discards stale
results while any already-running blocking computation retains its resource leases.

## Space persistence commands

Space persistence is entirely Rust-owned. Reads and writes cross typed Rust commands; multi-statement invariants execute on one SQLx transaction. These commands accept domain-shaped payloads and none accepts arbitrary SQL from the WebView.

- `plugin:spaces|load_space_edit_snapshot` — load the authoritative Structure/Layout/Edit-State projection and edit revision;
- `plugin:spaces|execute_space_edit` — validate and commit one typed structure command with optimistic revision and idempotent mutation receipt;
- `plugin:spaces|undo_space_edit` and `plugin:spaces|redo_space_edit` — replay Rust-owned aggregate history with revision checks;
- `plugin:spaces|search_structure_global` — search active Group and Section titles across non-archived Spaces without treating containers as knowledge content;
- `plugin:spaces|revoke_relations` / `plugin:spaces|restore_relations` — revoke or restore one relation selection in a single database transaction;
- `plugin:spaces|get_space_edit_receipt` — resolve an ambiguous IPC result by mutation identity without retrying a business operation;
- `plugin:spaces|create_nodes` — atomically insert content rows and their Structure nodes and layouts at an explicit parent, appending to the structure loaded in that write transaction instead of a caller revision, and answer with `CreatedNodes` (the nodes as stored and the edit revision reached);
- `plugin:spaces|update_nodes` — normalize authoritative knowledge revisions, update affected knowledge atomically, and return the committed node payloads;
- `plugin:spaces|discard_pending_content` — abandon one failed pending creation by deleting its content and Structure/Layout atomically without leaving soft-deleted state for undo, against the structure loaded in that write transaction;
- `plugin:spaces|load_canvas_view_state` and `plugin:spaces|save_canvas_view_state` — persist only the disposable camera;
- `plugin:spaces|import_structure_clipboard` — validate and commit a remapped structure subtree, content and internal relations as one mutation;
- `plugin:spaces|index_knowledge` — index current knowledge for a Space or a selected set of nodes;
- `plugin:spaces|move_structure_selection` — move explicit Structure roots, content and affected relations between two revision-checked Spaces atomically;
- `plugin:spaces|delete_space_permanently` — require an archived user Space, collect all owned asset paths and cascade-delete the Space atomically;
- `plugin:spaces|import_space_package` — read a selected current-version archive, validate/remap its references and assets, restore it transactionally, and return the new Space;
- `plugin:spaces|export_space_package` — collect the Space snapshot and write its archive inside one Rust use case;
- `plugin:spaces|import_json_canvas_file` — read the selected file, acquire bounded relative resources, map domain content and commit against the expected Space edit revision;
- `plugin:spaces|cancel_json_canvas_import` — request cancellation of the complete import by mutation ID; copied assets are cleaned up before the operation settles; a committed receipt wins a late cancellation;
- `plugin:spaces|export_json_canvas_file` — validate the projected visual document and publish the document and its exact managed resources;
- `plugin:spaces|mirror_space_to_folder` — write the projected canvas, its notes and managed resources and the Space's knowledge rows into a dialog-granted folder as a deterministic mirror, replacing and removing only files that mirror owns;
- `plugin:spaces|request_media_transcription`, `plugin:spaces|retry_enrichment_job`, `plugin:spaces|cancel_enrichment_job` — submit control intents to the Rust processing owner;
- `plugin:spaces|generate_media_insights` — generate and publish insights against the captured current media knowledge;
- `plugin:spaces|await_space_runtime` — await the Rust-owned startup recovery gate without rerunning recovery.

## Governed execution commands

- `plugin:spaces|list_space_actions` projects the single versioned Action catalog. `plugin:spaces|start_space_action` accepts canvas resource creation with source IDs/revisions and an optional explicit target; Rust owns authorization, target resolution and the Action Run. Builtin Agent and MCP reuse the same invocation/execution boundary.
- A desktop Agent turn is submitted like any conversation task; Rust continues the conversation's ACP runtime when it still holds that conversation and starts a new one from the stored history otherwise ([spaces.md](spaces.md)). Cancelling the turn's Run stops the Agent's turn, not its runtime; deleting the conversation closes the runtime and removes its workspace.
- Run commands list Runs, steps and ordered events; request pause/resume/cancel; resolve a resource review; reconcile unknown external outcomes; retry failed Run steps into a new Run; and produce a content-redacted diagnostic bundle.
- Conversation drafts use `load_conversation_draft`, `save_conversation_draft`,
  `remove_conversation_draft` and `move_conversation_draft`; the Spaces baseline owns unsent text
  and managed attachment references. External-file display names require picker/drop authorization
  again after restart.
- Builtin Agent conversation reads are `list_conversations`, `list_conversation_messages` and
  `load_conversation_branch_messages`; the last returns the complete branch for Renderer-owned file export.
  `archive_conversation` and `unarchive_conversation` are separate intents accepting
  only a conversation identity. Task state reads live in conversations/queries; closing a view does not own task lifetime.
- The Space MCP surface exposes explicit read, Action and Run routes. Mutations enter SpaceAction authorization; Run control additionally requires the same external principal that created the Run.
- `plugin:spaces|decide_external_agent_permission` resolves one actual ACP permission request using only an option advertised by that request; absence of a decision is cancellation, never implicit approval.

Saved Website networking is Rust-owned: the crate-level web capture module performs HTTP fetching and returns a neutral document/image result; `plugin:spaces|capture_web_resource` maps it into a Space response and persists direct images. `plugin:spaces|import_web_image` persists optional favicon/preview-image URLs discovered inside a saved document.

## System preview command

- `plugin:spaces|preview_asset` — authorizes one managed Space asset and shows it the way the platform shows content: Quick Look on macOS, the associated application on Windows and Linux. The engine is internal Rust code and never accepts an untrusted Renderer path directly.
- `plugin:spaces|preview_image` — renders the image's saved edit through Rust and shows that rendering the same way, so the unedited source never reaches the platform.
- The action is available on every platform; media retains its own spacebar playback behavior.

## Command registration review

When adding or removing an IPC command, review the Rust handler, build-time plugin registration, generated permissions, window capability and production caller together. This document does not maintain an unverified list of unused commands. Knip checks Renderer reachability within its configured entries; it does not prove Rust handler reachability or grant correctness. The exact namespace and synchronization policy is in [naming-conventions.md](naming-conventions.md).

## Generation, rendering and desktop lifecycle names

Editor text transformations use `plugin:ai|transform_editor_text_stream`; translation uses
`plugin:ai|translate_text_stream`. Both operations stream progress and retain explicit cancellation.
`plugin:ai|describe_model_spec` answers what one provider model accepts — its input modes, frames,
lengths and reference budgets — from the verified catalog in [system-architecture.md](system-architecture.md)
§Remote model contracts. It is a read of static data, so a control offers only what the selected
model accepts instead of discovering a refusal after a Run started.
Internal provider completion APIs keep their model terminology. Spaces generation enters `start_space_action` with a concrete versioned Action ID;
transformations use `derive_image`, and deterministic
video edits use `render_video_edit`; subtitle burn-in uses the `add-video-subtitles` Action and
image-layer splitting uses the `split-image-layers` Action and sticker-sheet slicing the
`slice-sticker-sheet` Action. Cancellation names the ongoing
operation (`cancel_run`). Both publish several resources from one invocation: like every
other Action it reserves one output node before the handler runs, and the handler reserves the rest
once discovery reports how many layers the image carries. The layer count is therefore a property
of the image rather than an input, and it never appears in the request. One split is one Run, so it
is cancelled like any other Run while each layer still has its own derivation ID.
Video generation and committed video rendering cancellation use `derivationId`; disposable proxy processing retains `jobId`.

`get_image_operation_capabilities`, `check_image_cutout_source` and `list_video_fonts` are queries.
They share the Spaces transport namespace with state-changing commands.

Desktop startup calls `plugin:desktop|mark_exit_coordinator_ready` to announce that exit decisions can
be handled, and `open_main_window` to show either the usable product or recoverable error surface.
The latter does not claim bootstrap succeeded. The flat updater commands are
`get_update_configuration`, `check_for_update` and `install_update`; their manual permission grants
are synchronized with the app handler and Renderer callers.
