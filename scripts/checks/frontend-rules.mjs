export const MAX_VUE_NON_BLANK_LINES = 280;

const BANNED_DIRS = new Set([
  "application",
  "domain",
  "infrastructure",
  "services",
  "utils",
  "helpers",
  "composables",
  "common",
  "misc",
  "platform",
  "types",
  "schemas",
]);

const ALLOWED_CORE_DIRS = new Set(["src/features/spaces/canvas/core", "src/shared/contracts/generated/core"]);

const BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record|Result)\.vue$/u;
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|d))?\.ts$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*\.test)(?:\.test)?\.ts$/u;
const BANNED_TS_NAME =
  /(?:^|\/)(?:core-|base-|common-|native-|result\.)|-(?:database|service|native|result)\.ts$|detail/iu;

const LOCAL_STORAGE_ALLOWLIST = new Set([
  "src/app/workspace-session.ts",
  "src/features/spaces/session/workbench-session.ts",
  "src/features/spaces/document-editing/presentation/use-space-tiptap-surface.ts",
  "src/features/spaces/speech/video-dubbing/presentation/VideoTranslationControls.vue",
]);

const HTML_DND_PATTERN =
  /\bdraggable=["']true["']|:draggable=["']true["']|@drop(?:=|\.)|@dragover\b|\.dataTransfer\b/u;
const CANVAS_FLOAT_PATTERN = /\b(?:material-overlay|shadow-popover|shadow-dialog)\b/u;
const CANVAS_NODES_DIR = "src/features/spaces/canvas/workbench/presentation/nodes/";

function blankOrNewline(ch) {
  return ch === "\n" ? "\n" : " ";
}

function consumeLineComment(source, out, start) {
  let i = start;
  while (i < source.length && source[i] !== "\n") {
    out.push(" ");
    i += 1;
  }
  return i;
}

function consumeBlockComment(source, out, start) {
  let i = start;
  out.push(" ", " ");
  i += 2;
  while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
    out.push(blankOrNewline(source[i]));
    i += 1;
  }
  if (i < source.length) {
    out.push(" ", " ");
    i += 2;
  }
  return i;
}

function consumeQuoted(source, out, start) {
  let i = start;
  const quote = source[i];
  out.push(quote);
  i += 1;
  while (i < source.length) {
    if (source[i] === "\\" && i + 1 < source.length) {
      out.push(" ", blankOrNewline(source[i + 1]));
      i += 2;
    } else if (source[i] === quote) {
      out.push(quote);
      return i + 1;
    } else {
      out.push(blankOrNewline(source[i]));
      i += 1;
    }
  }
  return i;
}

const MASK_TOKEN_CONSUMERS = [
  { isStart: (source, i) => source[i] === "/" && source[i + 1] === "/", consume: consumeLineComment },
  { isStart: (source, i) => source[i] === "/" && source[i + 1] === "*", consume: consumeBlockComment },
  { isStart: (source, i) => "'\"`".includes(source[i]), consume: consumeQuoted },
];

export function maskJsCommentsAndStrings(source) {
  const out = [];
  let i = 0;
  while (i < source.length) {
    const token = MASK_TOKEN_CONSUMERS.find((consumer) => consumer.isStart(source, i));
    if (token) {
      i = token.consume(source, out, i);
      continue;
    }
    out.push(source[i]);
    i += 1;
  }
  return out.join("");
}

export function checkDirectoryName(name, rel, violations) {
  if (BANNED_DIRS.has(name)) violations.push(`${rel}: forbidden catch-all directory "${name}"`);
  if (name === "components" && rel.startsWith("src/features/")) {
    violations.push(`${rel}: forbidden generic "components/" directory inside a feature`);
  }
  if (name === "core" && !ALLOWED_CORE_DIRS.has(rel)) {
    violations.push(`${rel}: unauthorized "core/" directory`);
  }
}

export function checkTestFilename(name, rel, violations) {
  if (name.endsWith(".ts") && !TEST_TS.test(name)) {
    violations.push(`${rel}: test filename must be kebab-case.ts or ComponentName.test.ts`);
  }
}

export function checkTsFilename(name, rel, siblingDirNames, violations) {
  if (name === "index.ts") violations.push(`${rel}: barrel index.ts files are forbidden`);
  const stem = name.slice(0, -3);
  if (siblingDirNames.has(stem)) violations.push(`${rel}: sibling file and directory sharing stem "${stem}"`);
  if (!KEBAB_TS.test(name)) violations.push(`${rel}: TypeScript filename must be kebab-case`);
  if (BANNED_TS_NAME.test(name)) {
    violations.push(
      `${rel}: forbidden vague/generic filename pattern (avoid result/detail/service/core/base)`,
    );
  }
  if (name.endsWith("-types.ts") && name !== "object-types.ts") {
    violations.push(`${rel}: forbidden "*-types.ts" filename`);
  }
  if (rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    violations.push(`${rel}: redundant "-schema.ts" suffix inside schema/ directory`);
  }
}

export function checkVueFilename(name, rel, violations) {
  if (!PASCAL_VUE.test(name)) violations.push(`${rel}: Vue SFC filename must be PascalCase`);
  if (BANNED_VUE_SUFFIX.test(name)) violations.push(`${rel}: forbidden generic Vue component suffix`);
}

const CONTENT_RULES = [
  {
    scan: "masked",
    contains: "JSON.parse(JSON.stringify(",
    message: "use structuredClone instead of JSON.parse(JSON.stringify(...))",
  },
  {
    scan: "masked",
    contains: "invokeCommand<unknown>",
    message: "invokeCommand<unknown> is forbidden; specify a concrete response type",
  },
  {
    scan: "raw",
    contains: "plugin:secrets|",
    exemptFile: "src/foundation/secrets/secret-store.ts",
    message: "plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts",
  },
  {
    scan: "raw",
    pattern: HTML_DND_PATTERN,
    message: "HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag",
  },
  {
    scan: "masked",
    pattern: /\blocalStorage\b/u,
    exemptFiles: LOCAL_STORAGE_ALLOWLIST,
    message: "localStorage is confined to approved session persistence files",
  },
];

function contentRuleViolates(rule, rel, source, masked) {
  const text = rule.scan === "masked" ? masked : source;
  const matched = rule.contains ? text.includes(rule.contains) : rule.pattern.test(text);
  if (!matched) return false;
  if (rule.exemptFile === rel) return false;
  return !rule.exemptFiles?.has(rel);
}

function checkVueLineBudget(rel, source, maxVueLines, violations) {
  const nonBlank = source.split("\n").filter((line) => line.trim().length > 0).length;
  if (nonBlank > maxVueLines) violations.push(`${rel}: ${nonBlank} non-blank lines (max ${maxVueLines})`);
}

function checkVueScriptSetup(rel, source, violations) {
  for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
    if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
      violations.push(`${rel}: Vue SFC must use <script setup lang="ts">`);
    }
  }
}

function checkVueScopedApply(rel, source, violations) {
  for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
    if (/@apply\b/u.test(css)) violations.push(`${rel}: @apply inside <style scoped> is forbidden`);
  }
}

function checkCanvasNodeFloat(rel, source, violations) {
  if (!rel.startsWith(CANVAS_NODES_DIR) || rel.endsWith("Bar.vue")) return;
  if (CANVAS_FLOAT_PATTERN.test(source)) {
    violations.push(`${rel}: canvas node surfaces must not use floating popover/dialog elevation`);
  }
}

export function checkSourceContent(rel, source, maxVueLines, violations) {
  if (rel.endsWith(".vue")) {
    checkVueLineBudget(rel, source, maxVueLines, violations);
    checkVueScriptSetup(rel, source, violations);
    checkVueScopedApply(rel, source, violations);
    checkCanvasNodeFloat(rel, source, violations);
  }
  const masked = maskJsCommentsAndStrings(source);
  for (const rule of CONTENT_RULES) {
    if (contentRuleViolates(rule, rel, source, masked)) violations.push(`${rel}: ${rule.message}`);
  }
}
