import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_BANNED_DIRS = [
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
];

const DEFAULT_IGNORE_DIRS = ["generated", "locales", "node_modules", "dist", ".git"];
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|spec|d))?\.tsx?$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*\.test)(?:\.(?:test|spec))?\.tsx?$/u;
const DEFAULT_BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record)\.vue$/u;
const DEFAULT_BANNED_TS_NAME = /(?:^|\/)(?:core-|base-|common-|native-)|-(?:database|service|native)\.tsx?$/u;

function toPosix(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join("/");
}

function addFinding(findings, file, rule, message) {
  findings.push({ file, rule, message });
}

function checkVueContent(rel, source, rules, findings) {
  if (rules.requireVueScriptSetupTs) {
    for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
      if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
        addFinding(findings, rel, "vue-script-setup-ts", "Vue SFC must use <script setup lang=\"ts\">");
      }
    }
  }
  if (rules.forbidScopedApply) {
    for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
      if (/@apply\b/u.test(css)) {
        addFinding(findings, rel, "no-scoped-apply", "@apply inside <style scoped> is forbidden");
      }
    }
  }
}

function checkCustomRules(rel, source, customRules, findings) {
  for (const rule of customRules) {
    if (rule.includePrefix && !rel.startsWith(rule.includePrefix)) continue;
    if (rule.excludeFiles?.includes(rel)) continue;
    if (rule.extensions?.length && !rule.extensions.some((ext) => rel.endsWith(ext))) continue;
    const regex = new RegExp(rule.pattern, rule.flags ?? "u");
    if (regex.test(source)) {
      addFinding(findings, rel, rule.id ?? "custom-pattern", rule.message ?? `Matched forbidden pattern ${rule.pattern}`);
    }
  }
}

function checkTsName(name, rel, dirNames, rules, findings) {
  if (rules.forbidBarrelIndex && (name === "index.ts" || name === "index.tsx")) {
    addFinding(findings, rel, "no-barrel-index", "barrel index.ts files are forbidden");
  }
  const stem = name.replace(/\.tsx?$/u, "");
  if (rules.forbidSiblingFileAndDir && dirNames.has(stem)) {
    addFinding(findings, rel, "no-sibling-file-dir", `sibling file and directory sharing stem "${stem}"`);
  }
  if (rules.enforceKebabTs && !KEBAB_TS.test(name)) {
    addFinding(findings, rel, "kebab-ts-filename", "TypeScript filename must be kebab-case");
  }
  if (rules.bannedTsNameRegex && rules.bannedTsNameRegex.test(name)) {
    addFinding(findings, rel, "no-generic-ts-name", "forbidden generic TypeScript filename pattern");
  }
  if (rules.forbidTypesSuffix && name.endsWith("-types.ts") && !rules.allowedTypesFiles.has(name)) {
    addFinding(findings, rel, "no-types-suffix", "forbidden \"*-types.ts\" filename");
  }
  if (rules.forbidRedundantSchemaSuffix && rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    addFinding(findings, rel, "no-redundant-schema-suffix", "redundant \"-schema.ts\" suffix inside schema/");
  }
}

function checkVueName(name, rel, rules, findings) {
  if (rules.enforcePascalVue && !PASCAL_VUE.test(name)) {
    addFinding(findings, rel, "pascal-vue-filename", "Vue SFC filename must be PascalCase");
  }
  if (rules.bannedVueSuffixRegex && rules.bannedVueSuffixRegex.test(name)) {
    addFinding(findings, rel, "no-generic-vue-suffix", "forbidden generic Vue component suffix");
  }
}

function buildRules(options) {
  return {
    bannedDirs: new Set(options.bannedDirs ?? DEFAULT_BANNED_DIRS),
    ignoreDirs: new Set(options.ignoreDirs ?? DEFAULT_IGNORE_DIRS),
    allowedCoreDirs: new Set(options.allowedCoreDirs ?? []),
    allowedTypesFiles: new Set(options.allowedTypesFiles ?? []),
    featuresPrefix: options.featuresPrefix ?? "src/features/",
    forbidFeatureComponentsDir: options.forbidFeatureComponentsDir ?? true,
    forbidBarrelIndex: options.forbidBarrelIndex ?? true,
    forbidSiblingFileAndDir: options.forbidSiblingFileAndDir ?? true,
    enforceKebabTs: options.enforceKebabTs ?? true,
    enforcePascalVue: options.enforcePascalVue ?? true,
    forbidTypesSuffix: options.forbidTypesSuffix ?? true,
    forbidRedundantSchemaSuffix: options.forbidRedundantSchemaSuffix ?? true,
    requireVueScriptSetupTs: options.requireVueScriptSetupTs ?? true,
    forbidScopedApply: options.forbidScopedApply ?? true,
    forbidJsonDeepClone: options.forbidJsonDeepClone ?? true,
    bannedVueSuffixRegex:
      options.bannedVueSuffixPattern === false
        ? null
        : options.bannedVueSuffixPattern
          ? new RegExp(options.bannedVueSuffixPattern, "u")
          : DEFAULT_BANNED_VUE_SUFFIX,
    bannedTsNameRegex:
      options.bannedTsNamePattern === false
        ? null
        : options.bannedTsNamePattern
          ? new RegExp(options.bannedTsNamePattern, "u")
          : DEFAULT_BANNED_TS_NAME,
    customPatternRules: options.customPatternRules ?? [],
  };
}

export function runFrontendStructureAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const srcRel = options.src ?? "src";
  const srcDir = path.resolve(root, srcRel);
  const rules = buildRules(options);
  const findings = [];
  let checkedFiles = 0;

  if (!fs.existsSync(srcDir)) {
    return { checkedFiles: 0, findings: [{ file: srcRel, rule: "missing-src", message: `source directory not found: ${srcRel}` }] };
  }

  function walkTests(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkTests(full);
      else if (/\.tsx?$/u.test(entry.name) && rules.enforceKebabTs && !TEST_TS.test(entry.name)) {
        addFinding(findings, toPosix(root, full), "test-filename", "test filename must be kebab-case.ts or ComponentName.test.ts");
      }
    }
  }

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const dirNames = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(root, full);
      if (entry.isDirectory()) {
        if (rules.ignoreDirs.has(entry.name)) continue;
        if (entry.name === "__tests__") {
          walkTests(full);
          continue;
        }
        if (rules.bannedDirs.has(entry.name)) {
          addFinding(findings, rel, "no-catchall-dir", `forbidden catch-all directory "${entry.name}"`);
        }
        if (rules.forbidFeatureComponentsDir && entry.name === "components" && rel.startsWith(rules.featuresPrefix)) {
          addFinding(findings, rel, "no-feature-components-dir", 'forbidden generic "components/" inside feature; prefer "presentation/"');
        }
        if (entry.name === "core" && !rules.allowedCoreDirs.has(rel)) {
          addFinding(findings, rel, "unauthorized-core-dir", 'unauthorized "core/" directory (allowlist only headless kernels or contract roots)');
        }
        walk(full);
        continue;
      }

      const isTs = /\.tsx?$/u.test(entry.name);
      const isVue = entry.name.endsWith(".vue");
      if (!isTs && !isVue) continue;

      checkedFiles += 1;
      if (isTs) checkTsName(entry.name, rel, dirNames, rules, findings);
      if (isVue) checkVueName(entry.name, rel, rules, findings);

      const source = fs.readFileSync(full, "utf8");
      if (isVue) checkVueContent(rel, source, rules, findings);
      if (rules.forbidJsonDeepClone && source.includes("JSON.parse(JSON.stringify(")) {
        addFinding(findings, rel, "prefer-structured-clone", "use structuredClone instead of JSON.parse(JSON.stringify(...))");
      }
      checkCustomRules(rel, source, rules.customPatternRules, findings);
    }
  }

  walk(srcDir);
  return { checkedFiles, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        src: { type: "string" },
        config: { type: "string" },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help) {
    console.log("Usage: node audit-frontend-structure.mjs [--root <dir>] [--src <dir>] [--config <file>] [--format text|json]");
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  let fileConfig = {};
  if (values.config) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
      fileConfig = parsed.frontendStructure ?? parsed;
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const result = runFrontendStructureAudit({
    ...fileConfig,
    root: values.root,
    src: values.src ?? fileConfig.src ?? "src",
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`Frontend structure audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Frontend structure audit passed (${result.checkedFiles} file(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
