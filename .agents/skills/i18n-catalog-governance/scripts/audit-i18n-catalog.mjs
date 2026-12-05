import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const BCP47_SEGMENT = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/u;
const CAMEL_KEY = /^[a-z][A-Za-z0-9]*$/u;
const DEFAULT_PLURAL_COUNTS = {
  ru: [3],
  fr: [1, 2],
  de: [1, 2],
  es: [1, 2],
  "pt-BR": [1, 2],
  it: [1, 2],
};

function toCamel(segment) {
  return segment.replace(/-([a-z0-9])/gu, (_, ch) => ch.toUpperCase());
}

function addFinding(findings, file, rule, message) {
  findings.push({ file, rule, message });
}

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

function loadLocaleCatalog(localeDir, locale, rawNamespaces, findings) {
  const files = collectJsonFiles(localeDir).sort((a, b) => a.rel.localeCompare(b.rel));
  const messages = new Map();
  for (const { rel, full } of files) {
    const namespace = rel
      .slice(0, -5)
      .split("/")
      .map(toCamel)
      .join(".");
    const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
    flattenTree(parsed, namespace, rawNamespaces, messages, findings, `${locale}/${rel}`);
  }
  return { files: files.map((f) => f.rel), messages };
}

function extractPlaceholders(text) {
  return [...new Set([...text.matchAll(/\{([A-Za-z0-9_]+)\}/gu)].map((m) => m[1]))].sort();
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
        const source = fs.readFileSync(full, "utf8");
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
    if (!baseKeys.has(key)) {
      addFinding(findings, "dynamic-keys", "unresolved-dynamic-key", `dynamic key "${key}" does not exist in base locale`);
    }
  }

  const seenPrefixes = new Set();
  for (const prefix of dynamicPrefixes) {
    if (seenPrefixes.has(prefix)) {
      addFinding(findings, "dynamic-keys", "duplicate-dynamic-prefix", `duplicate dynamic prefix "${prefix}"`);
    }
    seenPrefixes.add(prefix);
    const segments = prefix.split(".").filter(Boolean);
    if (!prefix.endsWith(".") || segments.length < 2) {
      addFinding(findings, "dynamic-keys", "invalid-dynamic-prefix", `dynamic prefix "${prefix}" must end with "." and have >= 2 segments`);
    } else if (![...baseKeys].some((key) => key.startsWith(prefix))) {
      addFinding(findings, "dynamic-keys", "unresolved-dynamic-prefix", `dynamic prefix "${prefix}" matches no keys in base locale`);
    }
  }

  const sortedPrefixes = [...seenPrefixes].sort();
  for (let i = 0; i < sortedPrefixes.length; i += 1) {
    for (let j = i + 1; j < sortedPrefixes.length; j += 1) {
      if (sortedPrefixes[j].startsWith(sortedPrefixes[i])) {
        addFinding(
          findings,
          "dynamic-keys",
          "overlapping-dynamic-prefix",
          `dynamic prefix "${sortedPrefixes[j]}" overlaps with "${sortedPrefixes[i]}"`,
        );
      }
    }
  }
}

export function runI18nCatalogAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const localesDirRel = options.localesDir ?? "src/locales";
  const localesAbs = path.resolve(root, localesDirRel);
  const baseLocale = options.baseLocale ?? "en";
  const pluralSeparator = options.pluralSeparator ?? " | ";
  const pluralCounts = { ...DEFAULT_PLURAL_COUNTS, ...(options.pluralFormCounts ?? {}) };
  const rawNamespaces = options.rawKeyNamespaces ?? [];
  const findings = [];

  if (!fs.existsSync(localesAbs)) {
    addFinding(findings, localesDirRel, "missing-locales-dir", `locales directory not found: ${localesDirRel}`);
    return { locales: [], findings };
  }

  const localeDirs = fs
    .readdirSync(localesAbs, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();

  const catalogs = new Map();
  for (const locale of localeDirs) {
    if (!BCP47_SEGMENT.test(locale)) {
      addFinding(findings, `${localesDirRel}/${locale}`, "bcp47-locale-casing", `locale directory "${locale}" violates BCP-47 casing`);
    }
    catalogs.set(locale, loadLocaleCatalog(path.join(localesAbs, locale), locale, rawNamespaces, findings));
  }

  const base = catalogs.get(baseLocale);
  if (!base) {
    addFinding(findings, localesDirRel, "missing-base-locale", `base locale "${baseLocale}" directory not found`);
    return { locales: localeDirs, findings };
  }

  const baseKeys = new Set(base.messages.keys());
  const pluralKeys = [...base.messages.entries()].filter(([, val]) => val.includes(pluralSeparator)).map(([k]) => k);

  for (const [locale, catalog] of catalogs.entries()) {
    if (locale === baseLocale) continue;
    for (const file of base.files) {
      if (!catalog.files.includes(file)) {
        addFinding(findings, `${localesDirRel}/${locale}/${file}`, "missing-locale-file", `missing file compared to ${baseLocale}`);
      }
    }
    for (const file of catalog.files) {
      if (!base.files.includes(file)) {
        addFinding(findings, `${localesDirRel}/${locale}/${file}`, "extra-locale-file", `extra file not present in ${baseLocale}`);
      }
    }
    for (const [key, baseVal] of base.messages.entries()) {
      if (!catalog.messages.has(key)) {
        addFinding(findings, `${localesDirRel}/${locale}`, "missing-locale-key", `missing key "${key}"`);
        continue;
      }
      const locVal = catalog.messages.get(key);
      const basePh = extractPlaceholders(baseVal);
      const locPh = extractPlaceholders(locVal);
      if (JSON.stringify(basePh) !== JSON.stringify(locPh)) {
        addFinding(
          findings,
          `${localesDirRel}/${locale}`,
          "placeholder-mismatch",
          `key "${key}" placeholders [${locPh.join(", ")}] differ from ${baseLocale} [${basePh.join(", ")}]`,
        );
      }
    }
    for (const key of catalog.messages.keys()) {
      if (!baseKeys.has(key)) {
        addFinding(findings, `${localesDirRel}/${locale}`, "extra-locale-key", `extra key "${key}" not present in ${baseLocale}`);
      }
    }
    const allowedForms = pluralCounts[locale];
    if (allowedForms) {
      for (const key of pluralKeys) {
        const val = catalog.messages.get(key);
        if (!val) continue;
        const count = val.split(pluralSeparator).length;
        if (!allowedForms.includes(count)) {
          addFinding(
            findings,
            `${localesDirRel}/${locale}`,
            "plural-form-count",
            `plural key "${key}" has ${count} form(s) (expected ${allowedForms.join(" or ")})`,
          );
        }
      }
    }
  }

  const dynamicKeys = options.dynamicKeys ?? [];
  const dynamicPrefixes = options.dynamicKeyPrefixes ?? [];
  auditDynamicDeclarations(baseKeys, dynamicKeys, dynamicPrefixes, findings);

  if (options.srcDir) {
    const topNamespaces = [...new Set([...baseKeys].map((k) => k.split(".")[0]))];
    const { staticCalls, referencedLiterals } = collectSourceUsage(root, options.srcDir, localesDirRel, topNamespaces);
    for (const key of staticCalls) {
      if (!baseKeys.has(key)) {
        addFinding(findings, options.srcDir, "missing-static-key", `static translation call references missing key "${key}"`);
      }
    }
    if (options.checkDeadKeys !== false) {
      const dynamicSet = new Set(dynamicKeys);
      for (const key of baseKeys) {
        const reachable =
          staticCalls.has(key) ||
          referencedLiterals.has(key) ||
          dynamicSet.has(key) ||
          dynamicPrefixes.some((prefix) => key.startsWith(prefix));
        if (!reachable) {
          addFinding(findings, `${localesDirRel}/${baseLocale}`, "unused-locale-key", `key "${key}" is never referenced in ${options.srcDir}`);
        }
      }
    }
  }

  return { locales: localeDirs, baseKeyCount: baseKeys.size, findings };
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
    console.log(`i18n catalog audit passed (${result.locales.length} locale(s), ${result.baseKeyCount} key(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
