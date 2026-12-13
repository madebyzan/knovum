const JUNK_DRAWER_DIRS = new Set(["utils", "helpers", "common", "misc"]);
const BANNED_LAYER_DIRS = new Set([
  "application",
  "domain",
  "infrastructure",
  "services",
  "composables",
  "platform",
  "types",
  "schemas",
]);
const ALLOWED_CORE_DIRS = new Set(["src/features/spaces/canvas/core", "src/shared/contracts/generated/core"]);
const ALLOWED_TYPES_FILES = new Set(["object-types.ts"]);

const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|spec|d))?\.ts$/u;
const KEBAB_OR_PASCAL_TSX = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec|d))?\.tsx$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec))?\.tsx?$/u;
const BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record|Result)\.vue$/u;
const BANNED_TS_NAME =
  /(?:^|\/)(?:core-|base-|common-|native-|result\.)|-(?:database|service|native|result)\.ts$|detail/iu;

export function checkDirectoryName(entryName, rel, violations) {
  if (JUNK_DRAWER_DIRS.has(entryName)) {
    violations.push(`${rel}: avoid catch-all junk-drawer directory "${entryName}"`);
  } else if (BANNED_LAYER_DIRS.has(entryName)) {
    violations.push(`${rel}: forbidden generic layer directory "${entryName}"`);
  }
  if (entryName === "components" && rel.startsWith("src/features/")) {
    violations.push(`${rel}: forbidden generic "components/" inside feature; prefer "presentation/"`);
  }
  if (entryName === "core" && !ALLOWED_CORE_DIRS.has(rel)) {
    violations.push(`${rel}: unauthorized "core/" directory`);
  }
}

function checkTypeScriptSuffixes(name, rel, violations) {
  if (BANNED_TS_NAME.test(name)) {
    violations.push(`${rel}: avoid generic TypeScript filename pattern`);
  }
  if (name.endsWith("-types.ts") && !ALLOWED_TYPES_FILES.has(name)) {
    violations.push(`${rel}: forbidden "*-types.ts" filename`);
  }
  if (rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    violations.push(`${rel}: redundant "-schema.ts" suffix inside schema/`);
  }
}

export function checkTypeScriptName(name, rel, siblingDirNames, violations) {
  if (name === "index.ts" || name === "index.tsx") {
    violations.push(`${rel}: avoid barrel index.ts files; import concrete module owners`);
  }
  const stem = name.replace(/\.tsx?$/u, "");
  if (siblingDirNames.has(stem)) {
    violations.push(`${rel}: sibling file and directory sharing stem "${stem}"`);
  }
  const validCase = name.endsWith(".tsx") ? KEBAB_OR_PASCAL_TSX.test(name) : KEBAB_TS.test(name);
  if (!validCase) {
    violations.push(`${rel}: TypeScript filename must be kebab-case`);
  }
  checkTypeScriptSuffixes(name, rel, violations);
}

export function checkVueName(name, rel, violations) {
  if (!PASCAL_VUE.test(name)) {
    violations.push(`${rel}: Vue SFC filename must be PascalCase`);
  }
  if (BANNED_VUE_SUFFIX.test(name)) {
    violations.push(`${rel}: generic container/bucket suffix in "${name}"; name by domain responsibility`);
  }
}

export function checkTestName(name, rel, violations) {
  if (/\.tsx?$/u.test(name) && !TEST_TS.test(name)) {
    violations.push(`${rel}: test filename must be kebab-case or ComponentName.(test|spec).ts`);
  }
}

const MODEL_SUFFIX_RE = /-models?\.ts$/u;
const RUNTIME_DECLARATION_RE =
  /(?:^|\n)[ \t]*(?:export[ \t]+(?:default[ \t]+)?(?:async[ \t]+)?)?(?:const|let|var|function|class|enum)\b/u;

function stripTsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/\/\/[^\n]*/gu, "");
}

export function checkTypeOnlyModelFile(name, rel, source, violations) {
  if (!MODEL_SUFFIX_RE.test(name) || name.endsWith(".d.ts")) return;
  if (!RUNTIME_DECLARATION_RE.test(stripTsComments(source))) {
    violations.push(
      `${rel}: pure-type "*-model(s).ts" file is a disguised "*-types.ts" dump; colocate types with their owner or include domain model logic`,
    );
  }
}
