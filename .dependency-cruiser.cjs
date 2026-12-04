const fs = require("node:fs");
const path = require("node:path");

const featuresDirectory = path.join(__dirname, "src/features");
const featureNames = fs
  .readdirSync(featuresDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const featureIsolationRules = featureNames.map((featureName) => ({
  name: `feature-${featureName}-is-isolated`,
  comment: "A feature may depend on foundation/shared code, but never on another feature.",
  from: { path: `^src/features/${featureName}(?:/|$)` },
  to: { path: `^src/features/(?!${featureName}(?:/|$))` },
}));

const spacesPresentation = "^src/features/spaces/.+/presentation(?:/|$)";

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      from: {},
      to: { circular: true },
    },
    {
      name: "production-does-not-import-tests",
      from: { path: "^src/", pathNot: "(?:^|/)__tests__/" },
      to: { path: "(?:^|/)__tests__/" },
    },
    {
      name: "renderer-has-no-document-generation-engine",
      comment: "Document serialization belongs to Rust documents/generation; the Renderer submits intent.",
      from: { path: "^src(?:/|$)" },
      to: {
        path: "node_modules/(?:pptxgenjs|docx|pdfkit)(?:/|$)",
      },
    },
    {
      name: "renderer-has-no-sql-client",
      comment: "SQLite authority is Rust-only; WebView code may not import the Tauri SQL client.",
      from: { path: "^src(?:/|$)" },
      to: {
        path: "node_modules/@tauri-apps/plugin-sql(?:/|$)",
      },
    },
    {
      name: "shared-is-leaf",
      comment: "Shared contracts and UI cannot depend on application, shell, foundation, or feature code.",
      from: { path: "^src/shared(?:/|$)" },
      to: { path: "^src/(?:app|shell|foundation|features)(?:/|$)" },
    },
    {
      name: "foundation-is-independent",
      comment: "Foundation may use shared/vendor APIs, never application composition, shell, or features.",
      from: { path: "^src/foundation(?:/|$)" },
      to: { path: "^src/(?:app|shell|features)(?:/|$)" },
    },
    {
      name: "features-do-not-own-shell",
      comment: "Features consume foundation/shared contracts and cannot depend on app composition or shell.",
      from: { path: "^src/features(?:/|$)" },
      to: { path: "^src/(?:app|shell)(?:/|$)" },
    },
    {
      name: "shell-does-not-own-features",
      comment: "The shell renders composition-root contracts without importing feature implementation.",
      from: { path: "^src/shell(?:/|$)" },
      to: { path: "^src/features(?:/|$)" },
    },
    {
      name: "shell-does-not-own-app",
      comment: "The shell is reusable workbench UI and cannot depend on the app composition root.",
      from: { path: "^src/shell(?:/|$)" },
      to: { path: "^src/app(?:/|$)" },
    },
    {
      name: "no-feature-deep-penetration",
      comment: "App composition may only import top-level public entrypoints of a feature.",
      from: { path: "^src/(?:app(?:/|$)|KnovumApp\\.vue$|main\\.ts$)", pathNot: "(?:^|/)__tests__/" },
      to: { path: "^src/features/[^/]+/.+/" },
    },
    {
      name: "presentation-uses-no-ipc-or-persistence",
      comment:
        "Components and presentation consume capability operations; IPC transport and persistence belong to their owners.",
      from: {
        path: "(?:[.]vue$|^src/shell/|^src/features/[^/]+/.+/presentation/)",
        pathNot: "(?:^|/)__tests__/",
      },
      to: {
        path: ["^src/foundation/ipc/invoke-command[.]ts$", "/persistence(?:/|$)", "-ipc\\.ts$", "/ipc\\.ts$"],
      },
    },
    {
      name: "spaces-presentation-does-not-own-persistence",
      comment: "Space presentation consumes capability and query contracts, never persistence adapters.",
      from: { path: spacesPresentation },
      to: {
        path: "^src/features/spaces/(?:canvas/engine-konva/persistence|structure/(?:space-edit-operations|structure-transfer-operations|nodes/node-operations)|credentials/credential-storage|knowledge/(?:persistence|relations/relation-operations)|scenes/scene-operations|search/global-search|workspace/space-operations)(?:/|$|\\.ts$)",
      },
    },
    {
      name: "spaces-core-does-not-depend-on-presentation",
      comment: "Only the Space composition surfaces may import presentation components.",
      from: {
        path: "^src/features/spaces/(?!SpaceView\\.vue$|use-spaces-workspace\\.ts$)",
        pathNot: "(?:^|/)(?:__tests__|presentation)/",
      },
      to: { path: spacesPresentation },
    },
    {
      name: "spaces-model-is-pure-leaf",
      comment: "Space domain models are pure L0 leaves and cannot depend on any other Space subdomain.",
      from: { path: "^src/features/spaces/model(?:/|$)", pathNot: "(?:^|/)__tests__/" },
      to: { path: "^src/features/spaces/(?!model(?:/|$))" },
    },
    {
      name: "canvas-core-is-headless",
      comment:
        "canvas/core is strictly headless: zero Vue, Pinia, Konva, session, or presentation dependencies.",
      from: { path: "^src/features/spaces/canvas/core(?:/|$)", pathNot: "(?:^|/)__tests__/" },
      to: {
        path: [
          "^node_modules/(?:vue|pinia|konva|vue-konva|@vueuse)(?:/|$)",
          "^src/features/spaces/session(?:/|$)",
          "^src/features/spaces/canvas/(?:engine-konva|minimap|workbench)(?:/|$)",
          spacesPresentation,
        ],
      },
    },
    {
      name: "spaces-infrastructure-does-not-depend-on-presentation",
      comment: "Capability-owned repositories and persistence adapters cannot depend on Space UI.",
      from: {
        path: "^src/features/spaces/(?:canvas/engine-konva/persistence|structure/(?:space-edit-operations|structure-transfer-operations|nodes/node-operations)|credentials/credential-storage|knowledge/(?:persistence|relations/relation-operations)|scenes/scene-operations|search/global-search|workspace/space-operations)(?:/|$|\\.ts$)",
      },
      to: { path: spacesPresentation },
    },
    {
      name: "konva-is-confined-to-the-spaces-adapter",
      comment:
        "Only the Spaces Konva adapters (canvas/engine-konva and video-editing/stage) may depend on Konva packages.",
      from: {
        path: "^src/(?!features/spaces/(?:canvas/engine-konva|video-editing/stage)(?:/|$))",
        pathNot: "(?:^|/)__tests__/",
      },
      to: {
        path: "node_modules/(?:konva|vue-konva)(?:/|$)",
      },
    },
    {
      name: "spaces-business-does-not-depend-on-konva-implementation",
      comment: "Only the neutral canvas host inside engine-konva may assemble the Konva implementation.",
      from: {
        path: "^src/features/spaces/(?!canvas/engine-konva(?:/|$))",
        pathNot: "(?:^|/)__tests__/",
      },
      to: {
        path: "^src/features/spaces/canvas/engine-konva/(?!host/CanvasSurfaceHost[.]vue$|canvas-overlay-camera[.]ts$|viewport-zoom[.]ts$|persistence/)",
      },
    },
    {
      name: "canvas-host-only-assembles-the-konva-surface",
      comment: "The neutral host may assemble the adapter entry component, never its internals.",
      from: { path: "^src/features/spaces/canvas/engine-konva/host(?:/|$)" },
      to: {
        path: "^src/features/spaces/canvas/engine-konva/(?!KonvaCanvasSurface[.]vue$|host/|canvas-overlay-camera[.]ts$|persistence/)",
      },
    },
    {
      name: "konva-adapter-does-not-own-canvas-exchange",
      comment:
        "The Konva adapter implements neutral canvas editing and never parses or serializes exchange formats.",
      from: {
        path: "^src/features/spaces/canvas/engine-konva(?:/|$)",
        pathNot: "^src/features/spaces/canvas/engine-konva/host(?:/|$)",
      },
      to: { path: "^src/features/spaces/canvas-exchange(?:/|$)" },
    },
    {
      name: "spaces-session-projection-does-not-depend-on-package-format",
      from: { path: "^src/features/spaces/session/space-projection[.]ts$" },
      to: { path: "^src/features/spaces/package/" },
    },
    {
      name: "spaces-capability-budgets-do-not-depend-on-session",
      from: {
        path: "^src/features/spaces/(?:ingestion/files/(?:concurrency-budget|import-transfer|processing-scheduler)|media/(?:inference-budget|actions))[.]ts$",
      },
      to: { path: "^src/features/spaces/session/" },
    },
    ...featureIsolationRules,
  ].map((rule) => Object.assign(rule, { severity: "error" })),
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "module", "browser", "default"],
    },
  },
};
