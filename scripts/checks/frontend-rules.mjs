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

const ALLOWED_CORE_DIRS = new Set([
  "src/features/spaces/canvas/core",
  "src/shared/contracts/generated/core",
]);

const BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record|Result)\.vue$/u;
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|d))?\.ts$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*\.test)(?:\.test)?\.ts$/u;
const BANNED_TS_NAME = /(?:^|\/)(?:core-|base-|common-|native-|result\.)|-(?:database|service|native|result)\.ts$|detail/iu;

const LOCAL_STORAGE_ALLOWLIST = new Set([
  "src/app/workspace-session.ts",
  "src/features/spaces/session/workbench-session.ts",
  "src/features/spaces/document-editing/presentation/use-space-tiptap-surface.ts",
  "src/features/spaces/speech/video-dubbing/presentation/VideoTranslationControls.vue",
]);

const HTML_DND_PATTERN = /\bdraggable=["']true["']|:draggable=["']true["']|@drop(?:=|\.)|@dragover\b|\.dataTransfer\b/u;
const CANVAS_FLOAT_PATTERN = /\b(?:material-overlay|shadow-popover|shadow-dialog)\b/u;

export function maskJsCommentsAndStrings(source) {
  const out = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        out.push(" ");
        i += 1;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      out.push(" ", " ");
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        out.push(source[i] === "\n" ? "\n" : " ");
        i += 1;
      }
      if (i < source.length) {
        out.push(" ", " ");
        i += 2;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out.push(quote);
      i += 1;
      while (i < source.length) {
        if (source[i] === "\\" && i + 1 < source.length) {
          out.push(" ", source[i + 1] === "\n" ? "\n" : " ");
          i += 2;
        } else if (source[i] === quote) {
          out.push(quote);
          i += 1;
          break;
        } else {
          out.push(source[i] === "\n" ? "\n" : " ");
          i += 1;
        }
      }
      continue;
    }
    out.push(ch);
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
    violations.push(`${rel}: forbidden vague/generic filename pattern (avoid result/detail/service/core/base)`);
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

export function checkSourceContent(rel, source, maxVueLines, violations) {
  if (rel.endsWith(".vue")) {
    const nonBlank = source.split("\n").filter((line) => line.trim().length > 0).length;
    if (nonBlank > maxVueLines) {
      violations.push(`${rel}: ${nonBlank} non-blank lines (max ${maxVueLines})`);
    }
    for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
      if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
        violations.push(`${rel}: Vue SFC must use <script setup lang="ts">`);
      }
    }
    for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
      if (/@apply\b/u.test(css)) violations.push(`${rel}: @apply inside <style scoped> is forbidden`);
    }
    if (
      rel.startsWith("src/features/spaces/canvas/workbench/presentation/nodes/") &&
      !rel.endsWith("Bar.vue") &&
      CANVAS_FLOAT_PATTERN.test(source)
    ) {
      violations.push(`${rel}: canvas node surfaces must not use floating popover/dialog elevation`);
    }
  }

  const masked = maskJsCommentsAndStrings(source);
  if (masked.includes("JSON.parse(JSON.stringify(")) {
    violations.push(`${rel}: use structuredClone instead of JSON.parse(JSON.stringify(...))`);
  }
  if (masked.includes("invokeCommand<unknown>")) {
    violations.push(`${rel}: invokeCommand<unknown> is forbidden; specify a concrete response type`);
  }
  if (source.includes("plugin:secrets|") && rel !== "src/foundation/secrets/secret-store.ts") {
    violations.push(`${rel}: plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts`);
  }
  if (HTML_DND_PATTERN.test(source)) {
    violations.push(`${rel}: HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag`);
  }
  if (/\blocalStorage\b/u.test(masked) && !LOCAL_STORAGE_ALLOWLIST.has(rel)) {
    violations.push(`${rel}: localStorage is confined to approved session persistence files`);
  }
}
