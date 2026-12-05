import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { addFinding } from "./lib/catalog-files.mjs";
import { discoverAndLoadCatalogs } from "./lib/catalog-loader.mjs";
import { auditLocaleAgainstBase, isPluralMessage } from "./lib/catalog-rules.mjs";
import { auditDynamicDeclarations } from "./lib/dynamic-keys.mjs";
import { collectSourceUsage } from "./lib/source-usage.mjs";

const DEFAULT_PLURAL_COUNTS = { ru: [3], fr: [1, 2], de: [1, 2], es: [1, 2], "pt-BR": [1, 2], it: [1, 2] };

function buildAuditContext(options, { catalogs, findings, localesDirRel, baseLocale }) {
  const base = catalogs.get(baseLocale);
  const sep = options.pluralSeparator ?? " | ";
  const baseKeys = new Set(base.messages.keys());
  const pluralKeys = [...base.messages.entries()]
    .filter(([key, value]) => isPluralMessage(key, value, { sep, options }))
    .map(([key]) => key);
  return {
    options,
    findings,
    localesDirRel,
    baseLocale,
    sep,
    base,
    baseKeys,
    pluralKeys,
    pluralCounts: { ...DEFAULT_PLURAL_COUNTS, ...options.pluralFormCounts },
  };
}

function auditLocales(catalogs, ctx) {
  for (const [locale, catalog] of catalogs.entries()) {
    if (locale !== ctx.baseLocale) auditLocaleAgainstBase(locale, catalog, ctx);
  }
}

function auditStaticKeys(staticCalls, ctx) {
  const { findings, options, baseKeys } = ctx;
  for (const key of staticCalls) {
    if (!baseKeys.has(key)) {
      addFinding(
        findings,
        options.srcDir,
        "missing-static-key",
        `static call references missing key "${key}"`,
      );
    }
  }
}

function keyIsReachable(key, usage, dynamicSet, dynamicPrefixes) {
  return (
    usage.staticCalls.has(key) ||
    usage.referencedLiterals.has(key) ||
    dynamicSet.has(key) ||
    dynamicPrefixes.some((prefix) => key.startsWith(prefix))
  );
}

function auditDeadKeys(usage, ctx) {
  const { findings, options, localesDirRel, baseLocale, baseKeys } = ctx;
  const dynamicSet = new Set(options.dynamicKeys ?? []);
  const dynamicPrefixes = options.dynamicKeyPrefixes ?? [];
  for (const key of baseKeys) {
    if (!keyIsReachable(key, usage, dynamicSet, dynamicPrefixes)) {
      addFinding(
        findings,
        `${localesDirRel}/${baseLocale}`,
        "unused-locale-key",
        `key "${key}" is never referenced`,
      );
    }
  }
}

function auditSourceReferences(root, ctx) {
  const topNamespaces = [...new Set([...ctx.baseKeys].map((key) => key.split(".")[0]))];
  const usage = collectSourceUsage(root, ctx.options.srcDir, ctx.localesDirRel, topNamespaces);
  auditStaticKeys(usage.staticCalls, ctx);
  if (ctx.options.checkDeadKeys !== false) auditDeadKeys(usage, ctx);
}

export function runI18nCatalogAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const localesDirRel = options.localesDir ?? "src/locales";
  const localesAbs = path.resolve(root, localesDirRel);
  const baseLocale = options.baseLocale ?? "en";
  const findings = [];

  if (!fs.existsSync(localesAbs)) {
    addFinding(
      findings,
      localesDirRel,
      "missing-locales-dir",
      `locales directory not found: ${localesDirRel}`,
    );
    return { locales: [], findings };
  }

  const { mode, locales, catalogs } = discoverAndLoadCatalogs(
    localesAbs,
    localesDirRel,
    options.rawKeyNamespaces ?? [],
    findings,
  );
  if (!catalogs.has(baseLocale)) {
    addFinding(findings, localesDirRel, "missing-base-locale", `base locale "${baseLocale}" not found`);
    return { mode, locales, findings };
  }

  const ctx = buildAuditContext(options, { catalogs, findings, localesDirRel, baseLocale });
  auditLocales(catalogs, ctx);
  auditDynamicDeclarations(
    ctx.baseKeys,
    options.dynamicKeys ?? [],
    options.dynamicKeyPrefixes ?? [],
    findings,
  );
  if (options.srcDir) auditSourceReferences(root, ctx);

  return { mode, locales, baseKeyCount: ctx.baseKeys.size, findings };
}

function parseCliArgs() {
  try {
    return parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
        "locales-dir": { type: "string" },
        "src-dir": { type: "string" },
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

function loadFileConfig(values) {
  if (!values.config) return {};
  try {
    return JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
  } catch (error) {
    console.error(`Failed to load config: ${error.message}`);
    process.exit(2);
  }
}

function reportResult(result, format) {
  if (format === "json") {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (result.findings.length > 0) {
    console.error(`i18n catalog audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
    return;
  }
  console.log(
    `i18n catalog audit passed (${result.mode}, ${result.locales.length} locale(s), ${result.baseKeyCount} key(s)).`,
  );
}

function main() {
  const values = parseCliArgs();
  if (values.help) {
    console.log(
      "Usage: node audit-i18n-catalog.mjs [--root <dir>] [--config <file>] [--locales-dir <dir>] [--src-dir <dir>] [--format text|json]",
    );
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  const fileConfig = loadFileConfig(values);
  const result = runI18nCatalogAudit({
    ...fileConfig,
    root: values.root,
    localesDir: values["locales-dir"] ?? fileConfig.localesDir ?? "src/locales",
    srcDir: values["src-dir"] ?? fileConfig.srcDir,
  });
  reportResult(result, values.format);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
