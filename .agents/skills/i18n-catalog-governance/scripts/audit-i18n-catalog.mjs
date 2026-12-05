import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { stripSourceComments } from "./js-lexer.mjs";

const BCP47_SEGMENT = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/u;
const CAMEL_KEY = /^[a-z][A-Za-z0-9]*$/u;
const PLACEHOLDER_RX = /\{([A-Za-z0-9_]+)\}/gu;
const DEFAULT_PLURAL_COUNTS = { ru: [3], fr: [1, 2], de: [1, 2], es: [1, 2], "pt-BR": [1, 2], it: [1, 2] };

const toCamel = (segment) => segment.replace(/-([a-z0-9])/gu, (_, ch) => ch.toUpperCase());
const addFinding = (findings, file, rule, message) => findings.push({ file, rule, message });
const extractPlaceholders = (text) => [...new Set([...text.matchAll(PLACEHOLDER_RX)].map((m) => m[1]))].sort();

function collectJsonFiles(dir, relPrefix = "", out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) collectJsonFiles(full, rel, out);
    else if (entry.name.endsWith(".json")) out.push({ rel, full });
  }
  return out;
}

function flattenTree(obj, prefix, rawNamespaces, out, findings, fileLabel) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    const isRaw = rawNamespaces.some((ns) => fullKey === ns || fullKey.startsWith(`${ns}.`));
    if (!isRaw && !CAMEL_KEY.test(key)) {
      addFinding(findings, fileLabel, "key-camel-case", `key "${fullKey}" segment "${key}" must be camelCase`);
    }
    if (typeof value === "string") {
      out.set(fullKey, value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      flattenTree(value, fullKey, rawNamespaces, out, findings, fileLabel);
    } else {
      addFinding(findings, fileLabel, "invalid-message-value", `key "${fullKey}" must be a string or plain object`);
    }
  }
}

function discoverAndLoadCatalogs(localesAbs, localesDirRel, rawNamespaces, findings) {
  const entries = fs.readdirSync(localesAbs, { withFileTypes: true });
  const dirLocales = entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort();
  const fileLocales = entries
    .filter((e) => e.isFile() && e.name.endsWith(".json"))
    .map((e) => e.name.slice(0, -5))
    .sort();
  const catalogs = new Map();

  if (dirLocales.length > 0) {
    for (const locale of dirLocales) {
      if (!BCP47_SEGMENT.test(locale)) {
        addFinding(findings, `${localesDirRel}/${locale}`, "bcp47-locale-casing", `locale "${locale}" violates BCP-47 casing`);
      }
      const files = collectJsonFiles(path.join(localesAbs, locale)).sort((a, b) => a.rel.localeCompare(b.rel));
      const messages = new Map();
      for (const { rel, full } of files) {
        const ns = rel.slice(0, -5).split("/").map(toCamel).join(".");
        flattenTree(JSON.parse(fs.readFileSync(full, "utf8")), ns, rawNamespaces, messages, findings, `${locale}/${rel}`);
      }
      catalogs.set(locale, { files: files.map((f) => f.rel), messages });
    }
    return { mode: "directory", locales: dirLocales, catalogs };
  }

  for (const locale of fileLocales) {
    if (!BCP47_SEGMENT.test(locale)) {
      addFinding(findings, `${localesDirRel}/${locale}.json`, "bcp47-locale-casing", `locale "${locale}" violates BCP-47 casing`);
    }
    const messages = new Map();
    const full = path.join(localesAbs, `${locale}.json`);
    flattenTree(JSON.parse(fs.readFileSync(full, "utf8")), "", rawNamespaces, messages, findings, `${locale}.json`);
    catalogs.set(locale, { files: ["<root>.json"], messages });
  }
  return { mode: "single-file", locales: fileLocales, catalogs };
}

function isPluralMessage(key, value, separator, options) {
  if (!value.includes(separator)) return false;
  if (options.pluralKeys?.includes(key)) return true;
  if (options.pluralRequiresPlaceholder === false) return true;
  return extractPlaceholders(value).length > 0;
}

function collectSourceUsage(root, srcDirRel, localesDirRel, namespaces) {
  const srcDir = path.resolve(root, srcDirRel);
  const localesAbs = path.resolve(root, localesDirRel);
  const staticCalls = new Set();
  const referencedLiterals = new Set();
  if (!fs.existsSync(srcDir)) return { staticCalls, referencedLiterals };

  const callPattern = /(?:\$t|\bt)\(\s*["'`]([^"'`$]+)["'`]/gu;
  const nsRegex =
    namespaces.length > 0
      ? new RegExp(`["'\`]((?:${namespaces.map((n) => n.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})(?:\\.[A-Za-z0-9_-]+)*\\.?)["'\`]`, "gu")
      : null;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (full === localesAbs) continue;
      if (entry.isDirectory()) {
        if (["__tests__", "tests", "node_modules", "dist", "generated"].includes(entry.name)) continue;
        walk(full);
      } else if (/\.(?:ts|tsx|js|vue)$/u.test(entry.name) && !/\.(?:test|spec)\./u.test(entry.name)) {
        const source = stripSourceComments(fs.readFileSync(full, "utf8"), entry.name.endsWith(".vue"));
        for (const match of source.matchAll(callPattern)) staticCalls.add(match[1]);
        if (nsRegex) {
          for (const match of source.matchAll(nsRegex)) referencedLiterals.add(match[1]);
        }
      }
    }
  }
  walk(srcDir);
  return { staticCalls, referencedLiterals };
}

function auditDynamicDeclarations(baseKeys, dynamicKeys, dynamicPrefixes, findings) {
  const seenKeys = new Set();
  for (const key of dynamicKeys) {
    if (seenKeys.has(key)) addFinding(findings, "dynamic-keys", "duplicate-dynamic-key", `duplicate dynamic key "${key}"`);
    seenKeys.add(key);
    if (!baseKeys.has(key)) addFinding(findings, "dynamic-keys", "unresolved-dynamic-key", `dynamic key "${key}" missing from base locale`);
  }
  const seenPrefixes = new Set();
  for (const prefix of dynamicPrefixes) {
    if (seenPrefixes.has(prefix)) addFinding(findings, "dynamic-keys", "duplicate-dynamic-prefix", `duplicate prefix "${prefix}"`);
    seenPrefixes.add(prefix);
    if (!prefix.endsWith(".") || prefix.split(".").filter(Boolean).length < 2) {
      addFinding(findings, "dynamic-keys", "invalid-dynamic-prefix", `prefix "${prefix}" must end with "." and have >= 2 segments`);
    } else if (![...baseKeys].some((key) => key.startsWith(prefix))) {
      addFinding(findings, "dynamic-keys", "unresolved-dynamic-prefix", `prefix "${prefix}" matches no base keys`);
    }
  }
  const sorted = [...seenPrefixes].sort();
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      if (sorted[j].startsWith(sorted[i])) {
        addFinding(findings, "dynamic-keys", "overlapping-dynamic-prefix", `prefix "${sorted[j]}" overlaps "${sorted[i]}"`);
      }
    }
  }
}

export function runI18nCatalogAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const localesDirRel = options.localesDir ?? "src/locales";
  const localesAbs = path.resolve(root, localesDirRel);
  const baseLocale = options.baseLocale ?? "en";
  const sep = options.pluralSeparator ?? " | ";
  const pluralCounts = { ...DEFAULT_PLURAL_COUNTS, ...(options.pluralFormCounts ?? {}) };
  const findings = [];

  if (!fs.existsSync(localesAbs)) {
    addFinding(findings, localesDirRel, "missing-locales-dir", `locales directory not found: ${localesDirRel}`);
    return { locales: [], findings };
  }

  const { mode, locales, catalogs } = discoverAndLoadCatalogs(localesAbs, localesDirRel, options.rawKeyNamespaces ?? [], findings);
  const base = catalogs.get(baseLocale);
  if (!base) {
    addFinding(findings, localesDirRel, "missing-base-locale", `base locale "${baseLocale}" not found`);
    return { mode, locales, findings };
  }

  const baseKeys = new Set(base.messages.keys());
  const pluralKeys = [...base.messages.entries()].filter(([k, v]) => isPluralMessage(k, v, sep, options)).map(([k]) => k);

  for (const [locale, catalog] of catalogs.entries()) {
    if (locale === baseLocale) continue;
    for (const file of base.files) {
      if (!catalog.files.includes(file)) addFinding(findings, `${localesDirRel}/${locale}/${file}`, "missing-locale-file", `missing vs ${baseLocale}`);
    }
    for (const file of catalog.files) {
      if (!base.files.includes(file)) addFinding(findings, `${localesDirRel}/${locale}/${file}`, "extra-locale-file", `extra vs ${baseLocale}`);
    }
    for (const [key, baseVal] of base.messages.entries()) {
      if (!catalog.messages.has(key)) {
        addFinding(findings, `${localesDirRel}/${locale}`, "missing-locale-key", `missing key "${key}"`);
        continue;
      }
      const basePh = extractPlaceholders(baseVal);
      const locPh = extractPlaceholders(catalog.messages.get(key));
      if (JSON.stringify(basePh) !== JSON.stringify(locPh)) {
        addFinding(findings, `${localesDirRel}/${locale}`, "placeholder-mismatch", `key "${key}" placeholders [${locPh}] != ${baseLocale} [${basePh}]`);
      }
    }
    for (const key of catalog.messages.keys()) {
      if (!baseKeys.has(key)) addFinding(findings, `${localesDirRel}/${locale}`, "extra-locale-key", `extra key "${key}"`);
    }
    const allowedForms = pluralCounts[locale];
    if (allowedForms) {
      for (const key of pluralKeys) {
        const val = catalog.messages.get(key);
        if (!val) continue;
        const count = val.split(sep).length;
        if (!allowedForms.includes(count)) {
          addFinding(findings, `${localesDirRel}/${locale}`, "plural-form-count", `plural "${key}" has ${count} form(s), expected ${allowedForms.join(" or ")}`);
        }
      }
    }
  }

  const dynamicKeys = options.dynamicKeys ?? [];
  const dynamicPrefixes = options.dynamicKeyPrefixes ?? [];
  auditDynamicDeclarations(baseKeys, dynamicKeys, dynamicPrefixes, findings);

  if (options.srcDir) {
    const topNs = [...new Set([...baseKeys].map((k) => k.split(".")[0]))];
    const { staticCalls, referencedLiterals } = collectSourceUsage(root, options.srcDir, localesDirRel, topNs);
    for (const key of staticCalls) {
      if (!baseKeys.has(key)) addFinding(findings, options.srcDir, "missing-static-key", `static call references missing key "${key}"`);
    }
    if (options.checkDeadKeys !== false) {
      const dynamicSet = new Set(dynamicKeys);
      for (const key of baseKeys) {
        const reachable =
          staticCalls.has(key) || referencedLiterals.has(key) || dynamicSet.has(key) || dynamicPrefixes.some((p) => key.startsWith(p));
        if (!reachable) addFinding(findings, `${localesDirRel}/${baseLocale}`, "unused-locale-key", `key "${key}" is never referenced`);
      }
    }
  }

  return { mode, locales, baseKeyCount: baseKeys.size, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        config: { type: "string" },
        "locales-dir": { type: "string" },
        "src-dir": { type: "string" },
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
    console.log("Usage: node audit-i18n-catalog.mjs [--root <dir>] [--config <file>] [--locales-dir <dir>] [--src-dir <dir>] [--format text|json]");
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }

  let fileConfig = {};
  if (values.config) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
    } catch (error) {
      console.error(`Failed to load config: ${error.message}`);
      process.exit(2);
    }
  }

  const result = runI18nCatalogAudit({
    ...fileConfig,
    root: values.root,
    localesDir: values["locales-dir"] ?? fileConfig.localesDir ?? "src/locales",
    srcDir: values["src-dir"] ?? fileConfig.srcDir,
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`i18n catalog audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`i18n catalog audit passed (${result.mode}, ${result.locales.length} locale(s), ${result.baseKeyCount} key(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
