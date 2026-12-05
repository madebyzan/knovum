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
