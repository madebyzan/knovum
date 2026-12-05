import fs from "node:fs";
import path from "node:path";

const BCP47_SEGMENT = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/u;
const CAMEL_KEY = /^[a-z][A-Za-z0-9]*$/u;

const toCamel = (segment) => segment.replace(/-([a-z0-9])/gu, (_, ch) => ch.toUpperCase());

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

function flattenTree(obj, prefix, ctx) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    const isRaw = ctx.rawNamespaces.some((ns) => fullKey === ns || fullKey.startsWith(`${ns}.`));
    if (!isRaw && !CAMEL_KEY.test(key)) {
      addFinding(
        ctx.findings,
        ctx.fileLabel,
        "key-camel-case",
        `key "${fullKey}" segment "${key}" must be camelCase`,
      );
    }
    if (typeof value === "string") {
      ctx.messages.set(fullKey, value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      flattenTree(value, fullKey, ctx);
    } else {
      addFinding(
        ctx.findings,
        ctx.fileLabel,
        "invalid-message-value",
        `key "${fullKey}" must be a string or plain object`,
      );
    }
  }
}

function loadLocaleMessages(files, { rawNamespaces, findings, namespaceFor, labelFor }) {
  const messages = new Map();
  for (const file of files) {
    flattenTree(JSON.parse(fs.readFileSync(file.full, "utf8")), namespaceFor(file.rel), {
      rawNamespaces,
      findings,
      messages,
      fileLabel: labelFor(file.rel),
    });
  }
  return messages;
}

export { BCP47_SEGMENT, addFinding, collectJsonFiles, flattenTree, loadLocaleMessages, toCamel };
