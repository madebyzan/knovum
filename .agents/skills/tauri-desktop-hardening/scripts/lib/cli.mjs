import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export function parseCliArgs(optionsSpec) {
  try {
    return parseArgs({ options: optionsSpec, strict: true }).values;
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
}

export function enforceFormatOption(values, helpText) {
  if (values.help) {
    console.log(helpText);
    process.exit(0);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }
}

export function loadConfigSection(values, sectionKey, errorLabel) {
  if (!values.config) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(values.root, values.config), "utf8"));
    return parsed[sectionKey] ?? parsed;
  } catch (error) {
    console.error(`${errorLabel}: ${error.message}`);
    process.exit(2);
  }
}

export function printJson(result) {
  console.log(JSON.stringify(result, null, 2));
}

export function isMainModule(importMetaUrl) {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(importMetaUrl);
}
