import { severityFinding } from "./findings.mjs";

const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|spec|d))?\.ts$/u;
const KEBAB_OR_PASCAL_TSX = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec|d))?\.tsx$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec))?\.tsx?$/u;

function flag(ctx, severity, rule, message) {
  ctx.findings.push(severityFinding(severity, ctx.rel, rule, message));
}

function checkBarrelIndex(ctx) {
  const { name, rules } = ctx;
  const isRootIndex = ctx.rel === `${ctx.srcRel}/index.ts` || ctx.rel === `${ctx.srcRel}/index.tsx`;
  const isIndex = name === "index.ts" || name === "index.tsx";
  if (!rules.forbidBarrelIndex || !isIndex) return;
  if (rules.allowRootIndex && isRootIndex) return;
  flag(
    ctx,
    rules.smellSeverity,
    "no-barrel-index",
    "avoid barrel index.ts files; import concrete module owners",
  );
}

function checkSiblingFileDir(ctx) {
  if (!ctx.rules.forbidSiblingFileAndDir) return;
  const stem = ctx.name.replace(/\.tsx?$/u, "");
  if (!ctx.dirNames.has(stem)) return;
  flag(ctx, "error", "no-sibling-file-dir", `sibling file and directory sharing stem "${stem}"`);
}

function checkKebabTs(ctx) {
  if (!ctx.rules.enforceKebabTs) return;
  const isTsx = ctx.name.endsWith(".tsx");
  const validName = isTsx ? KEBAB_OR_PASCAL_TSX.test(ctx.name) : KEBAB_TS.test(ctx.name);
  if (validName) return;
  flag(
    ctx,
    ctx.rules.smellSeverity,
    "kebab-ts-filename",
    isTsx
      ? "TSX filename should be PascalCase (component) or kebab-case"
      : "TypeScript filename should be kebab-case",
  );
}

function checkGenericTsName(ctx) {
  const regex = ctx.rules.genericTsNameRegex;
  if (!regex || !regex.test(ctx.name)) return;
  flag(ctx, ctx.rules.smellSeverity, "no-generic-ts-name", "avoid generic TypeScript filename pattern");
}

function checkTypesSuffix(ctx) {
  const { name, rules } = ctx;
  if (!rules.forbidTypesSuffix || !name.endsWith("-types.ts")) return;
  if (rules.allowedTypesFiles.has(name)) return;
  flag(ctx, "error", "no-types-suffix", 'forbidden "*-types.ts" filename');
}

function checkRedundantSchemaSuffix(ctx) {
  const { name, rel, rules } = ctx;
  if (!rules.forbidRedundantSchemaSuffix) return;
  if (rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    flag(ctx, "error", "no-redundant-schema-suffix", 'redundant "-schema.ts" suffix inside schema/');
  }
}

export function checkTsName(ctx) {
  checkBarrelIndex(ctx);
  checkSiblingFileDir(ctx);
  checkKebabTs(ctx);
  checkGenericTsName(ctx);
  checkTypesSuffix(ctx);
  checkRedundantSchemaSuffix(ctx);
}

function checkPascalVueName(ctx) {
  if (ctx.rules.enforcePascalVue && !PASCAL_VUE.test(ctx.name)) {
    flag(ctx, ctx.rules.smellSeverity, "pascal-vue-filename", "Vue SFC filename should be PascalCase");
  }
}

function checkGenericVueSuffix(ctx) {
  const { name, rules } = ctx;
  if (rules.exemptVuePrefixes.some((prefix) => name.startsWith(prefix))) return;
  if (!rules.genericVueSuffixRegex || !rules.genericVueSuffixRegex.test(name)) return;
  flag(
    ctx,
    rules.smellSeverity,
    "no-generic-vue-suffix",
    `generic container/bucket suffix in "${name}"; name by domain responsibility`,
  );
}

export function checkVueName(name, rel, rules, findings) {
  const ctx = { name, rel, rules, findings };
  checkPascalVueName(ctx);
  checkGenericVueSuffix(ctx);
}

export function checkTestFilename(name, rel, rules, findings) {
  if (!/\.tsx?$/u.test(name) || !rules.enforceKebabTs || TEST_TS.test(name)) return;
  findings.push(
    severityFinding(
      rules.smellSeverity,
      rel,
      "test-filename",
      "test filename should be kebab-case or ComponentName.(test|spec).ts",
    ),
  );
}

export { TEST_TS };
