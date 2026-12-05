const PLACEHOLDER_RX = /\{([A-Za-z0-9_]+)\}/gu;

const extractPlaceholders = (text) =>
  [...new Set([...text.matchAll(PLACEHOLDER_RX)].map((m) => m[1]))].toSorted();

function isPluralMessage(key, value, ctx) {
  if (!value.includes(ctx.sep)) return false;
  if (ctx.options.pluralKeys?.includes(key)) return true;
  if (ctx.options.pluralRequiresPlaceholder === false) return true;
  return extractPlaceholders(value).length > 0;
}

function auditLocaleFiles(locale, catalog, ctx) {
  const { findings, localesDirRel, baseLocale, base } = ctx;
  const flag = (file, rule, message) =>
    findings.push({ file: `${localesDirRel}/${locale}/${file}`, rule, message });
  for (const file of base.files) {
    if (!catalog.files.includes(file)) flag(file, "missing-locale-file", `missing vs ${baseLocale}`);
  }
  for (const file of catalog.files) {
    if (!base.files.includes(file)) flag(file, "extra-locale-file", `extra vs ${baseLocale}`);
  }
}

function auditPlaceholderParity(key, baseVal, localeVal, ctx) {
  const { findings, localesDirRel, locale, baseLocale } = ctx;
  const basePh = extractPlaceholders(baseVal);
  const locPh = extractPlaceholders(localeVal);
  if (JSON.stringify(basePh) === JSON.stringify(locPh)) return;
  findings.push({
    file: `${localesDirRel}/${locale}`,
    rule: "placeholder-mismatch",
    message: `key "${key}" placeholders [${locPh}] != ${baseLocale} [${basePh}]`,
  });
}

function auditLocaleKeys(locale, catalog, ctx) {
  const { findings, localesDirRel, base, baseKeys } = ctx;
  const localeFile = `${localesDirRel}/${locale}`;
  for (const [key, baseVal] of base.messages.entries()) {
    if (!catalog.messages.has(key)) {
      findings.push({ file: localeFile, rule: "missing-locale-key", message: `missing key "${key}"` });
      continue;
    }
    auditPlaceholderParity(key, baseVal, catalog.messages.get(key), ctx);
  }
  for (const key of catalog.messages.keys()) {
    if (!baseKeys.has(key)) {
      findings.push({ file: localeFile, rule: "extra-locale-key", message: `extra key "${key}"` });
    }
  }
}

function auditPluralForms(locale, catalog, ctx) {
  const { findings, localesDirRel, sep, pluralCounts, pluralKeys } = ctx;
  const allowedForms = pluralCounts[locale];
  if (!allowedForms) return;
  for (const key of pluralKeys) {
    const val = catalog.messages.get(key);
    if (!val) continue;
    const count = val.split(sep).length;
    if (allowedForms.includes(count)) continue;
    findings.push({
      file: `${localesDirRel}/${locale}`,
      rule: "plural-form-count",
      message: `plural "${key}" has ${count} form(s), expected ${allowedForms.join(" or ")}`,
    });
  }
}

function auditLocaleAgainstBase(locale, catalog, ctx) {
  auditLocaleFiles(locale, catalog, ctx);
  auditLocaleKeys(locale, catalog, ctx);
  auditPluralForms(locale, catalog, ctx);
}

export { auditLocaleAgainstBase, extractPlaceholders, isPluralMessage };
