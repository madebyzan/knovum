import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { runFrontendStructureAudit } from "../../.agents/skills/architecture-guardrails/scripts/audit-frontend-structure.mjs";
import { DEFAULT_LINE_LIMITS } from "../../.agents/skills/architecture-guardrails/scripts/lib/line-budget.mjs";

const LOCAL_STORAGE_ALLOWLIST = [
  "src/app/workspace-session.ts",
  "src/features/spaces/session/workbench-session.ts",
  "src/features/spaces/document-editing/presentation/use-space-tiptap-surface.ts",
  "src/features/spaces/speech/video-dubbing/presentation/VideoTranslationControls.vue",
];

const CANVAS_NODES_DIR = "src/features/spaces/canvas/workbench/presentation/nodes/";

const FRONTEND_STRUCTURE_POLICY = {
  preset: "strict-modular",
  allowedCoreDirs: ["src/features/spaces/canvas/core", "src/shared/contracts/generated/core"],
  allowedTypesFiles: ["object-types.ts"],
  bannedTsNamePattern:
    /(?:^|\/)(?:core-|base-|common-|native-|result\.)|-(?:database|service|native|result)\.ts$|detail/iu,
  customPatternRules: [
    {
      id: "no-untyped-invoke-command",
      pattern: "invokeCommand<unknown>",
      mask: true,
      message: "invokeCommand<unknown> is forbidden; specify a concrete response type",
    },
    {
      id: "confine-secrets-ipc",
      pattern: "plugin:secrets\\|",
      excludeFiles: ["src/foundation/secrets/secret-store.ts"],
      message: "plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts",
    },
    {
      id: "no-html5-drag-and-drop",
      pattern:
        "\\bdraggable=[\"']true[\"']|:draggable=[\"']true[\"']|@drop(?:=|\\.)|@dragover\\b|\\.dataTransfer\\b",
      message: "HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag",
    },
    {
      id: "confine-local-storage",
      pattern: "\\blocalStorage\\b",
      mask: true,
      excludeFiles: LOCAL_STORAGE_ALLOWLIST,
      message: "localStorage is confined to approved session persistence files",
    },
    {
      id: "no-canvas-node-float-elevation",
      pattern: "\\b(?:material-overlay|shadow-popover|shadow-dialog)\\b",
      includePrefix: CANVAS_NODES_DIR,
      excludePattern: "Bar\\.vue$",
      extensions: [".vue"],
      message: "canvas node surfaces must not use floating popover/dialog elevation",
    },
  ],
};

function getChangedSrcFiles(root) {
  const gitStatus = spawnSync("git", ["status", "--porcelain", "--untracked-files=all", "--", "src"], {
    cwd: root,
    encoding: "utf8",
  });
  if (gitStatus.status !== 0) return null;
  const changedFiles = new Set();
  for (const line of gitStatus.stdout.split("\n")) {
    if (!line.trim()) continue;
    const rawPath = line.slice(3).trim();
    const targetPath = rawPath.includes(" -> ") ? rawPath.split(" -> ").pop() : rawPath;
    if (targetPath) changedFiles.add(targetPath.split(path.sep).join("/"));
  }
  return changedFiles;
}

export function runFrontendAudit({
  root = path.resolve(import.meta.dirname, "../.."),
  maxVueLines = DEFAULT_LINE_LIMITS[".vue"],
  changedOnly = false,
} = {}) {
  const repoRoot = path.resolve(root);
  const result = runFrontendStructureAudit({
    ...FRONTEND_STRUCTURE_POLICY,
    root: repoRoot,
    src: "src",
    maxVueLines,
    changedFiles: changedOnly ? getChangedSrcFiles(repoRoot) : null,
  });
  return {
    checkedFiles: result.checkedFiles,
    violations: result.findings.map(({ file, message }) => `${file}: ${message}`),
  };
}

function parseCliOptions() {
  try {
    return parseArgs({
      options: {
        root: { type: "string" },
        changed: { type: "boolean", default: false },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }).values;
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
}

function reportAudit(auditReport, { format, changed }) {
  if (format === "json") {
    console.log(JSON.stringify(auditReport, null, 2));
    return;
  }
  if (auditReport.violations.length > 0) {
    console.error(`Frontend audit failed with ${auditReport.violations.length} violation(s):`);
    for (const violation of auditReport.violations) console.error(`  - ${violation}`);
    return;
  }
  const scope = changed ? "changed files" : `${auditReport.checkedFiles} file(s)`;
  console.log(`Frontend audit passed (${scope}, max ${DEFAULT_LINE_LIMITS[".vue"]} Vue lines).`);
}

function runCli() {
  const values = parseCliOptions();
  if (values.help) {
    console.log(
      "Usage: node scripts/checks/frontend-audit.mjs [--root <dir>] [--changed] [--format text|json]",
    );
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  const auditReport = runFrontendAudit({
    root: values.root ?? path.resolve(import.meta.dirname, "../.."),
    changedOnly: values.changed,
  });
  reportAudit(auditReport, { format: values.format, changed: values.changed });
  process.exit(auditReport.violations.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runCli();
