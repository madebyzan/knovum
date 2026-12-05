import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const JUNK_DRAWER_DIRS = ["utils", "helpers", "common", "misc"];
const STRICT_ONLY_DIRS = ["application", "domain", "infrastructure", "services", "composables", "platform", "types", "schemas"];
const DEFAULT_IGNORE_DIRS = ["generated", "locales", "node_modules", "dist", ".git"];
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|spec|d))?\.ts$/u;
const KEBAB_OR_PASCAL_TSX = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec|d))?\.tsx$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*)(?:\.(?:test|spec))?\.tsx?$/u;
const DEFAULT_GENERIC_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record)\.vue$/u;
const DEFAULT_GENERIC_TS_NAME = /(?:^|\/)(?:core-|base-|common-|native-)|-(?:database|service|native)\.tsx?$/u;

function toPosix(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join("/");
}

function addFinding(findings, severity, file, rule, message) {
  findings.push({ severity, file, rule, message });
}

function maskJsCommentsAndStrings(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") {
        out.push(" ");
        i += 1;
      }
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      out.push(" ", " ");
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        out.push(src[i] === "\n" ? "\n" : " ");
        i += 1;
      }
      if (i < src.length) {
        out.push(" ", " ");
        i += 2;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out.push(quote);
      i += 1;
      while (i < src.length) {
        if (src[i] === "\\" && i + 1 < src.length) {
          out.push(" ", src[i + 1] === "\n" ? "\n" : " ");
          i += 2;
        } else if (src[i] === quote) {
          out.push(quote);
          i += 1;
          break;
        } else {
          out.push(src[i] === "\n" ? "\n" : " ");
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

function compileOptionalRegex(pattern, fallback, label) {
  if (pattern === false) return null;
  if (!pattern) return fallback;
  try {
    return new RegExp(pattern, "u");
  } catch (error) {
    throw new Error(`Invalid regex for ${label}: ${error.message}`);
  }
}

function buildRules(options) {
  const isStrictPreset = options.preset === "strict-modular";
  const smellSeverity = isStrictPreset ? "error" : "warn";
  const customRules = (options.customPatternRules ?? []).map((rule, idx) => {
    try {
      return { ...rule, regex: new RegExp(rule.pattern, rule.flags ?? "u") };
    } catch (error) {
      throw new Error(`Invalid regex in customPatternRules[${idx}] (${rule.id ?? "unnamed"}): ${error.message}`);
    }
  });

  return {
    smellSeverity,
    isStrictPreset,
    junkDirs: new Set(options.junkDirs ?? JUNK_DRAWER_DIRS),
    strictDirs: new Set(options.strictDirs ?? (isStrictPreset ? STRICT_ONLY_DIRS : [])),
    ignoreDirs: new Set(options.ignoreDirs ?? DEFAULT_IGNORE_DIRS),
    allowedCoreDirs: new Set(options.allowedCoreDirs ?? []),
    allowedTypesFiles: new Set(options.allowedTypesFiles ?? []),
    exemptVuePrefixes: options.exemptVuePrefixes ?? [],
    featuresPrefix: options.featuresPrefix ?? "src/features/",
    forbidFeatureComponentsDir: options.forbidFeatureComponentsDir ?? isStrictPreset,
    forbidUnauthorizedCoreDir: options.forbidUnauthorizedCoreDir ?? isStrictPreset,
    forbidBarrelIndex: options.forbidBarrelIndex ?? true,
    allowRootIndex: options.allowRootIndex ?? !isStrictPreset,
    forbidSiblingFileAndDir: options.forbidSiblingFileAndDir ?? true,
    enforceKebabTs: options.enforceKebabTs ?? true,
    enforcePascalVue: options.enforcePascalVue ?? true,
    forbidTypesSuffix: options.forbidTypesSuffix ?? isStrictPreset,
    forbidRedundantSchemaSuffix: options.forbidRedundantSchemaSuffix ?? isStrictPreset,
    requireVueScriptSetupTs: options.requireVueScriptSetupTs ?? true,
    forbidScopedApply: options.forbidScopedApply ?? true,
    forbidJsonDeepClone: options.forbidJsonDeepClone ?? true,
    genericVueSuffixRegex: compileOptionalRegex(options.bannedVueSuffixPattern, DEFAULT_GENERIC_VUE_SUFFIX, "bannedVueSuffixPattern"),
    genericTsNameRegex: isStrictPreset || options.bannedTsNamePattern
      ? compileOptionalRegex(options.bannedTsNamePattern, DEFAULT_GENERIC_TS_NAME, "bannedTsNamePattern")
      : null,
    customRules,
  };
}

function checkVueContent(rel, source, rules, findings) {
  if (rules.requireVueScriptSetupTs) {
    for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
      if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
        addFinding(findings, "error", rel, "vue-script-setup-ts", 'Vue SFC must use <script setup lang="ts">');
      }
    }
  }
  if (rules.forbidScopedApply) {
    for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
      if (/@apply\b/u.test(css)) {
        addFinding(findings, "error", rel, "no-scoped-apply", "@apply inside <style scoped> is forbidden");
      }
    }
  }
}

function checkTsName(name, rel, srcRel, dirNames, rules, findings) {
  const isRootIndex = rel === `${srcRel}/index.ts` || rel === `${srcRel}/index.tsx`;
  if (rules.forbidBarrelIndex && (name === "index.ts" || name === "index.tsx") && !(rules.allowRootIndex && isRootIndex)) {
    addFinding(findings, rules.smellSeverity, rel, "no-barrel-index", "avoid barrel index.ts files; import concrete module owners");
  }
  const stem = name.replace(/\.tsx?$/u, "");
  if (rules.forbidSiblingFileAndDir && dirNames.has(stem)) {
    addFinding(findings, "error", rel, "no-sibling-file-dir", `sibling file and directory sharing stem "${stem}"`);
  }
  if (rules.enforceKebabTs) {
    const validName = name.endsWith(".tsx") ? KEBAB_OR_PASCAL_TSX.test(name) : KEBAB_TS.test(name);
    if (!validName) {
      addFinding(
        findings,
        rules.smellSeverity,
        rel,
        "kebab-ts-filename",
        name.endsWith(".tsx")
          ? "TSX filename should be PascalCase (component) or kebab-case"
          : "TypeScript filename should be kebab-case",
      );
    }
  }
  if (rules.genericTsNameRegex && rules.genericTsNameRegex.test(name)) {
    addFinding(findings, rules.smellSeverity, rel, "no-generic-ts-name", "avoid generic TypeScript filename pattern");
  }
  if (rules.forbidTypesSuffix && name.endsWith("-types.ts") && !rules.allowedTypesFiles.has(name)) {
    addFinding(findings, "error", rel, "no-types-suffix", 'forbidden "*-types.ts" filename');
  }
  if (rules.forbidRedundantSchemaSuffix && rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    addFinding(findings, "error", rel, "no-redundant-schema-suffix", 'redundant "-schema.ts" suffix inside schema/');
  }
}

function checkVueName(name, rel, rules, findings) {
  if (rules.enforcePascalVue && !PASCAL_VUE.test(name)) {
    addFinding(findings, rules.smellSeverity, rel, "pascal-vue-filename", "Vue SFC filename should be PascalCase");
  }
  const isExemptPrimitive = rules.exemptVuePrefixes.some((prefix) => name.startsWith(prefix));
  if (!isExemptPrimitive && rules.genericVueSuffixRegex && rules.genericVueSuffixRegex.test(name)) {
    addFinding(
      findings,
      rules.smellSeverity,
      rel,
      "no-generic-vue-suffix",
      `generic container/bucket suffix in "${name}"; name by domain responsibility`,
    );
  }
}

export function runFrontendStructureAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const srcRel = (options.src ?? "src").replace(/\/+$/u, "");
  const srcDir = path.resolve(root, srcRel);
  const rules = buildRules(options);
  const findings = [];
  let checkedFiles = 0;

  if (!fs.existsSync(srcDir)) {
    return {
      checkedFiles: 0,
      findings: [{ severity: "error", file: srcRel, rule: "missing-src", message: `source directory not found: ${srcRel}` }],
    };
  }

  function walkTests(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walkTests(full);
      else if (/\.tsx?$/u.test(entry.name) && rules.enforceKebabTs && !TEST_TS.test(entry.name)) {
        addFinding(
          findings,
          rules.smellSeverity,
          toPosix(root, full),
          "test-filename",
          "test filename should be kebab-case or ComponentName.(test|spec).ts",
        );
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
        if (rules.junkDirs.has(entry.name)) {
          addFinding(findings, rules.smellSeverity, rel, "no-catchall-dir", `avoid catch-all junk-drawer directory "${entry.name}"`);
        } else if (rules.strictDirs.has(entry.name)) {
          addFinding(findings, "error", rel, "no-strict-banned-dir", `strict-modular forbids directory "${entry.name}"`);
        }
        if (rules.forbidFeatureComponentsDir && entry.name === "components" && rel.startsWith(rules.featuresPrefix)) {
          addFinding(findings, "error", rel, "no-feature-components-dir", 'forbidden generic "components/" inside feature; prefer "presentation/"');
        }
        if (rules.forbidUnauthorizedCoreDir && entry.name === "core" && !rules.allowedCoreDirs.has(rel)) {
          addFinding(findings, "error", rel, "unauthorized-core-dir", 'unauthorized "core/" directory');
        }
        walk(full);
        continue;
      }

      const isTs = /\.tsx?$/u.test(entry.name);
      const isVue = entry.name.endsWith(".vue");
      if (!isTs && !isVue) continue;

      checkedFiles += 1;
      if (isTs) checkTsName(entry.name, rel, srcRel, dirNames, rules, findings);
      if (isVue) checkVueName(entry.name, rel, rules, findings);

      const source = fs.readFileSync(full, "utf8");
      if (isVue) checkVueContent(rel, source, rules, findings);
      if (rules.forbidJsonDeepClone && maskJsCommentsAndStrings(source).includes("JSON.parse(JSON.stringify(")) {
        addFinding(findings, "error", rel, "prefer-structured-clone", "use structuredClone instead of JSON.parse(JSON.stringify(...))");
      }
      for (const rule of rules.customRules) {
        if (rule.includePrefix && !rel.startsWith(rule.includePrefix)) continue;
        if (rule.excludeFiles?.includes(rel)) continue;
        if (rule.extensions?.length && !rule.extensions.some((ext) => rel.endsWith(ext))) continue;
        if (rule.regex.test(source)) {
          addFinding(findings, rule.severity ?? "error", rel, rule.id ?? "custom-pattern", rule.message ?? `Matched ${rule.pattern}`);
        }
      }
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
        preset: { type: "string" },
        strict: { type: "boolean", default: false },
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
    console.log("Usage: node audit-frontend-structure.mjs [--root <dir>] [--src <dir>] [--config <file>] [--preset default|strict-modular] [--strict] [--format text|json]");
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

  let result;
  try {
    result = runFrontendStructureAudit({
      ...fileConfig,
      root: values.root,
      src: values.src ?? fileConfig.src ?? "src",
      preset: values.preset ?? fileConfig.preset ?? "default",
    });
  } catch (error) {
    console.error(`Configuration error: ${error.message}`);
    process.exit(2);
  }

  const failing = result.findings.filter((f) => values.strict || f.severity === "error");
  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    const status = failing.length > 0 ? "failed" : "passed with warnings";
    console.error(`Frontend structure audit ${status} (${result.findings.length} finding(s)):`);
    for (const item of result.findings) console.error(`  - [${item.severity}:${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`Frontend structure audit passed (${result.checkedFiles} file(s)).`);
  }
  process.exit(failing.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
