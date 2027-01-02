const SCRIPT_TAG = /<script\b([^>]*)>/gu;
const SCOPED_STYLE_TAG = /<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu;

const LOCAL_STORAGE_ALLOWLIST = new Set(["src/foundation/storage/local-storage.ts"]);

const BOUNDARY_RULES = [
  {
    regex: /invokeCommand<unknown>/u,
    mask: true,
    message: "invokeCommand<unknown> is forbidden; specify a concrete response type",
  },
  {
    regex: /\bOmit</u,
    mask: true,
    message:
      "raw Omit<T, K> does not validate keys; use StrictOmit<T, K> from src/shared/contracts/strict-omit",
  },
  {
    regex: /plugin:secrets\|/u,
    excludeFiles: new Set(["src/foundation/secrets/secret-store.ts"]),
    message: "plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts",
  },
  {
    regex: /\bdraggable=["']true["']|:draggable=["']true["']|@drop(?:=|\.)|@dragover\b|\.dataTransfer\b/u,
    message: "HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag",
  },
  {
    regex: /\blocalStorage\b/u,
    mask: true,
    excludeFiles: LOCAL_STORAGE_ALLOWLIST,
    message: "localStorage is confined to approved session persistence files",
  },
  {
    regex: /\b(?:material-overlay|shadow-popover|shadow-dialog)\b/u,
    includePrefix: "src/features/spaces/workbench/presentation/nodes/",
    excludePattern: /Bar\.vue$/u,
    extensions: [".vue"],
    message: "canvas node surfaces must not use floating popover/dialog elevation",
  },
  {
    regex: /import\s*\{[^}]*\b(?:Loader|Loader2|LoaderCircle)\b[^}]*\}\s*from\s*["']@lucide\/vue["']/u,
    message: "raw Lucide spinner icons are forbidden; use UiSpinner from src/shared/ui/UiSpinner.vue",
  },
  {
    regex: /\banimate-pulse\b/u,
    extensions: [".vue", ".ts"],
    message:
      "animate-pulse is forbidden; use UiSkeleton for placeholders, UiActivityMark/UiShimmerText for live work, or ui-live-breathe for live hardware indicators",
  },
  {
    regex: /\bcubic-bezier\(/u,
    extensions: [".vue", ".ts"],
    message:
      "hardcoded cubic-bezier(...) is forbidden; use motion easing tokens from src/styles/tokens.css (--ease-standard, --ease-panel, --ease-loop, --ease-decelerate, --ease-exit)",
  },
];

function maskOrNewline(ch) {
  return ch === "\n" ? "\n" : " ";
}

function consumeLineComment(src, out, start) {
  let i = start;
  while (i < src.length && src[i] !== "\n") {
    out.push(" ");
    i += 1;
  }
  return i;
}

function consumeBlockComment(src, out, start) {
  let i = start + 2;
  out.push(" ", " ");
  while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
    out.push(maskOrNewline(src[i]));
    i += 1;
  }
  if (i < src.length) {
    out.push(" ", " ");
    i += 2;
  }
  return i;
}

function consumeQuoted(src, out, start) {
  const quote = src[start];
  out.push(quote);
  let i = start + 1;
  while (i < src.length) {
    if (src[i] === "\\" && i + 1 < src.length) {
      out.push(" ", maskOrNewline(src[i + 1]));
      i += 2;
      continue;
    }
    if (src[i] === quote) {
      out.push(quote);
      return i + 1;
    }
    out.push(maskOrNewline(src[i]));
    i += 1;
  }
  return i;
}

function maskCommentsAndStrings(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") i = consumeLineComment(src, out, i);
    else if (ch === "/" && src[i + 1] === "*") i = consumeBlockComment(src, out, i);
    else if (ch === "'" || ch === '"' || ch === "`") i = consumeQuoted(src, out, i);
    else {
      out.push(ch);
      i += 1;
    }
  }
  return out.join("");
}

function ruleApplies(rule, rel) {
  if (rule.includePrefix && !rel.startsWith(rule.includePrefix)) return false;
  if (rule.excludeFiles?.has(rel)) return false;
  if (rule.excludePattern?.test(rel)) return false;
  return !rule.extensions || rule.extensions.some((ext) => rel.endsWith(ext));
}

export function checkVueSfcSyntax(rel, source, violations) {
  for (const [, attrs] of source.matchAll(SCRIPT_TAG)) {
    if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
      violations.push(`${rel}: Vue SFC must use <script setup lang="ts">`);
    }
  }
  for (const [, css] of source.matchAll(SCOPED_STYLE_TAG)) {
    if (/@apply\b/u.test(css)) {
      violations.push(`${rel}: @apply inside <style scoped> is forbidden`);
    }
  }
}

export function checkSourcePatterns(rel, source, violations) {
  const masked = maskCommentsAndStrings(source);
  if (masked.includes("JSON.parse(JSON.stringify(")) {
    violations.push(`${rel}: use structuredClone instead of JSON.parse(JSON.stringify(...))`);
  }
  for (const rule of BOUNDARY_RULES) {
    if (!ruleApplies(rule, rel)) continue;
    const text = rule.mask ? masked : source;
    if (rule.regex.test(text)) violations.push(`${rel}: ${rule.message}`);
  }
}
