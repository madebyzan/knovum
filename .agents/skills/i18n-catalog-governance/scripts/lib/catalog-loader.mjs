import fs from "node:fs";
import path from "node:path";

import {
  BCP47_SEGMENT,
  addFinding,
  collectJsonFiles,
  loadLocaleMessages,
  toCamel,
} from "./catalog-files.mjs";

function checkLocaleCasing(locale, fileLabel, findings) {
  if (!BCP47_SEGMENT.test(locale)) {
    addFinding(findings, fileLabel, "bcp47-locale-casing", `locale "${locale}" violates BCP-47 casing`);
  }
}

function discoverLocales(localesAbs) {
  const entries = fs.readdirSync(localesAbs, { withFileTypes: true });
  const dirLocales = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .toSorted();
  const fileLocales = entries
    .filter((e) => e.isFile() && e.name.endsWith(".json"))
    .map((e) => e.name.slice(0, -5))
    .toSorted();
  return { dirLocales, fileLocales };
}

function loadDirectoryCatalog(locale, ctx) {
  const { localesAbs, localesDirRel, rawNamespaces, findings } = ctx;
  checkLocaleCasing(locale, `${localesDirRel}/${locale}`, findings);
  const files = collectJsonFiles(path.join(localesAbs, locale)).toSorted((a, b) =>
    a.rel.localeCompare(b.rel),
  );
  const messages = loadLocaleMessages(files, {
    rawNamespaces,
    findings,
    namespaceFor: (rel) => rel.slice(0, -5).split("/").map(toCamel).join("."),
    labelFor: (rel) => `${locale}/${rel}`,
  });
  return { files: files.map((f) => f.rel), messages };
}

function loadFileCatalog(locale, ctx) {
  const { localesAbs, localesDirRel, rawNamespaces, findings } = ctx;
  checkLocaleCasing(locale, `${localesDirRel}/${locale}.json`, findings);
  const file = { rel: `${locale}.json`, full: path.join(localesAbs, `${locale}.json`) };
  const messages = loadLocaleMessages([file], {
    rawNamespaces,
    findings,
    namespaceFor: () => "",
    labelFor: () => `${locale}.json`,
  });
  return { files: ["<root>.json"], messages };
}

export function discoverAndLoadCatalogs(localesAbs, localesDirRel, rawNamespaces, findings) {
  const { dirLocales, fileLocales } = discoverLocales(localesAbs);
  const ctx = { localesAbs, localesDirRel, rawNamespaces, findings };
  const catalogs = new Map();
  if (dirLocales.length > 0) {
    for (const locale of dirLocales) catalogs.set(locale, loadDirectoryCatalog(locale, ctx));
    return { mode: "directory", locales: dirLocales, catalogs };
  }
  for (const locale of fileLocales) catalogs.set(locale, loadFileCatalog(locale, ctx));
  return { mode: "single-file", locales: fileLocales, catalogs };
}
