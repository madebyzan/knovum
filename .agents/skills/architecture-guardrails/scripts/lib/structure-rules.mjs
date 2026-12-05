const JUNK_DRAWER_DIRS = ["utils", "helpers", "common", "misc"];
const STRICT_ONLY_DIRS = [
  "application",
  "domain",
  "infrastructure",
  "services",
  "composables",
  "platform",
  "types",
  "schemas",
];
const DEFAULT_IGNORE_DIRS = ["generated", "locales", "node_modules", "dist", ".git"];
const DEFAULT_GENERIC_VUE_SUFFIX =
  /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record|Result)\.vue$/u;
const DEFAULT_GENERIC_TS_NAME =
  /(?:^|\/)(?:core-|base-|common-|native-)|-(?:database|service|native)\.tsx?$/u;

const FLAG_RULE_DEFAULTS = [
  { key: "exemptVuePrefixes", fallback: () => [] },
  { key: "featuresPrefix", fallback: () => "src/features/" },
  { key: "forbidFeatureComponentsDir", fallback: (options, strict) => strict },
  { key: "forbidUnauthorizedCoreDir", fallback: (options, strict) => strict },
  { key: "forbidBarrelIndex", fallback: () => true },
  { key: "allowRootIndex", fallback: (options, strict) => !strict },
  { key: "forbidSiblingFileAndDir", fallback: () => true },
  { key: "enforceKebabTs", fallback: () => true },
  { key: "enforcePascalVue", fallback: () => true },
  { key: "forbidTypesSuffix", fallback: (options, strict) => strict },
  { key: "forbidRedundantSchemaSuffix", fallback: (options, strict) => strict },
  { key: "requireVueScriptSetupTs", fallback: () => true },
  { key: "forbidScopedApply", fallback: () => true },
  { key: "forbidJsonDeepClone", fallback: () => true },
];

function compileOptionalRegex(pattern, fallback, label) {
  if (pattern instanceof RegExp) return pattern;
  if (pattern === false) return null;
  if (!pattern) return fallback;
  try {
    return new RegExp(pattern, "u");
  } catch (error) {
    throw new Error(`Invalid regex for ${label}: ${error.message}`);
  }
}

function toSet(value, fallback) {
  return new Set(value ?? fallback);
}

function pickFlagRules(options, isStrictPreset) {
  const flags = {};
  for (const { key, fallback } of FLAG_RULE_DEFAULTS) {
    flags[key] = options[key] ?? fallback(options, isStrictPreset);
  }
  return flags;
}

function buildTsNameRegex(options, isStrictPreset) {
  if (!isStrictPreset && !options.bannedTsNamePattern) return null;
  return compileOptionalRegex(options.bannedTsNamePattern, DEFAULT_GENERIC_TS_NAME, "bannedTsNamePattern");
}

function compileCustomRule(rule, idx) {
  try {
    return {
      id: rule.id,
      severity: rule.severity,
      pattern: rule.pattern,
      message: rule.message,
      includePrefix: rule.includePrefix,
      excludeFiles: rule.excludeFiles,
      excludePattern: rule.excludePattern ? new RegExp(rule.excludePattern, "u") : undefined,
      extensions: rule.extensions,
      mask: rule.mask === true,
      regex: new RegExp(rule.pattern, rule.flags ?? "u"),
    };
  } catch (error) {
    throw new Error(
      `Invalid regex in customPatternRules[${idx}] (${rule.id ?? "unnamed"}): ${error.message}`,
    );
  }
}

export function buildRules(options) {
  const isStrictPreset = options.preset === "strict-modular";
  return {
    ...pickFlagRules(options, isStrictPreset),
    smellSeverity: isStrictPreset ? "error" : "warn",
    isStrictPreset,
    junkDirs: toSet(options.junkDirs, JUNK_DRAWER_DIRS),
    strictDirs: toSet(options.strictDirs, isStrictPreset ? STRICT_ONLY_DIRS : []),
    ignoreDirs: toSet(options.ignoreDirs, DEFAULT_IGNORE_DIRS),
    allowedCoreDirs: toSet(options.allowedCoreDirs, []),
    allowedTypesFiles: toSet(options.allowedTypesFiles, []),
    genericVueSuffixRegex: compileOptionalRegex(
      options.bannedVueSuffixPattern,
      DEFAULT_GENERIC_VUE_SUFFIX,
      "bannedVueSuffixPattern",
    ),
    genericTsNameRegex: buildTsNameRegex(options, isStrictPreset),
    customRules: (options.customPatternRules ?? []).map(compileCustomRule),
  };
}
