import fs from "node:fs";
import path from "node:path";

const COLOR_GROUP_PATTERNS = [
  { group: "surface", regex: /(?<![a-z0-9-])(?:bg|from|to|via)-(surface-[a-z0-9-]+)(?![a-z0-9-])/gu },
  { group: "fg", regex: /(?<![a-z0-9-])(?:text|fill|stroke|caret)-(fg-[a-z0-9-]+)(?![a-z0-9-])/gu },
  {
    group: "stroke",
    regex: /(?<![a-z0-9-])(?:border|outline|ring|divide|decoration)-(stroke-[a-z0-9-]+)(?![a-z0-9-])/gu,
  },
];

const KNOVUM_VAR_REF_RE = /(?:var\(|\()(--knovum-[a-z0-9-]+)\)/gu;
const CSS_VAR_DECL_RE = /(--[a-z0-9-]+)\s*:/gu;

function walkCssFiles(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "__tests__") walkCssFiles(full, results);
    } else if (entry.name.endsWith(".css")) {
      results.push(full);
    }
  }
  return results;
}

function registerTokenVar(name, declared) {
  if (name.startsWith("--color-surface-")) declared.surface.add(name.slice("--color-".length));
  else if (name.startsWith("--color-fg-")) declared.fg.add(name.slice("--color-".length));
  else if (name.startsWith("--color-stroke-")) declared.stroke.add(name.slice("--color-".length));
  else if (name.startsWith("--knovum-")) declared.knovumVars.add(name);
}

export function loadDesignTokenIndex(root) {
  const tokensPath = path.join(root, "src/styles/tokens.css");
  if (!fs.existsSync(tokensPath)) return null;

  const declared = {
    surface: new Set(),
    fg: new Set(),
    stroke: new Set(),
    knovumVars: new Set(),
  };

  for (const match of fs.readFileSync(tokensPath, "utf8").matchAll(CSS_VAR_DECL_RE)) {
    registerTokenVar(match[1], declared);
  }
  for (const cssFile of walkCssFiles(path.join(root, "src"))) {
    if (cssFile === tokensPath) continue;
    for (const match of fs.readFileSync(cssFile, "utf8").matchAll(CSS_VAR_DECL_RE)) {
      if (match[1].startsWith("--knovum-")) declared.knovumVars.add(match[1]);
    }
  }
  return declared;
}

export function checkDesignTokens(rel, source, declared, violations) {
  if (!declared) return;
  const reported = new Set();
  const addOnce = (key, message) => {
    if (reported.has(key)) return;
    reported.add(key);
    violations.push(`${rel}: ${message}`);
  };

  for (const { group, regex } of COLOR_GROUP_PATTERNS) {
    const valid = declared[group];
    for (const match of source.matchAll(regex)) {
      const token = match[1];
      if (!valid.has(token)) {
        addOnce(
          `${group}:${token}`,
          `unknown design token "${token}" (not declared in src/styles/tokens.css)`,
        );
      }
    }
  }

  for (const match of source.matchAll(KNOVUM_VAR_REF_RE)) {
    const cssVar = match[1];
    if (!declared.knovumVars.has(cssVar)) {
      addOnce(`var:${cssVar}`, `unknown CSS custom property "${cssVar}" (not declared in src/**/*.css)`);
    }
  }
}
