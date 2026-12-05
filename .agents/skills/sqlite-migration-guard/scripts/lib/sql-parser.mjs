import fs from "node:fs";
import path from "node:path";

export function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/--[^\n]*/gu, " ");
}

export function normalizeIdent(raw) {
  return raw.replace(/["`[\]]/gu, "").toLowerCase();
}

function extractTriggerBody(sql, beginEndIdx) {
  const tokenRx = /\b(BEGIN|CASE|END)\b|'(?:''|[^'])*'/giu;
  tokenRx.lastIndex = beginEndIdx;
  let depth = 1;
  let match;
  while ((match = tokenRx.exec(sql)) !== null) {
    const word = match[1]?.toUpperCase();
    if (!word) continue;
    if (word === "BEGIN" || word === "CASE") depth += 1;
    else if (word === "END") {
      depth -= 1;
      if (depth === 0) return { endIdx: tokenRx.lastIndex, body: sql.slice(beginEndIdx, match.index) };
    }
  }
  return { endIdx: sql.length, body: sql.slice(beginEndIdx) };
}

export function parseTriggersFromSql(cleaned, rel, version, activeTriggers) {
  const stmtRx =
    /\b(?:DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)|CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)([\s\S]*?)\bBEGIN\b)/giu;
  let match;
  while ((match = stmtRx.exec(cleaned)) !== null) {
    if (match[1]) {
      activeTriggers.delete(normalizeIdent(match[1]));
      continue;
    }
    const rawName = match[2].replace(/["`[\]]/gu, "");
    const header = match[3];
    const { endIdx, body } = extractTriggerBody(cleaned, stmtRx.lastIndex);
    stmtRx.lastIndex = endIdx;
    activeTriggers.set(normalizeIdent(rawName), { name: rawName, header, body, file: rel, version });
  }
}

export function collectVirtualTables(cleaned, virtualTables) {
  for (const m of cleaned.matchAll(
    /CREATE\s+VIRTUAL\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)/giu,
  )) {
    virtualTables.add(normalizeIdent(m[1]));
  }
}

export function discoverMigrationFiles(dir, migrationsDirRel) {
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith(".sql")) {
      files.push({
        name: entry.name,
        versionSource: entry.name,
        rel: `${migrationsDirRel}/${entry.name}`,
        full: path.join(dir, entry.name),
      });
    } else if (entry.isDirectory() && !entry.name.startsWith(".")) {
      const upSql = path.join(dir, entry.name, "up.sql");
      if (fs.existsSync(upSql)) {
        files.push({
          name: `${entry.name}/up.sql`,
          versionSource: entry.name,
          rel: `${migrationsDirRel}/${entry.name}/up.sql`,
          full: upSql,
        });
      }
    }
  }
  return files;
}
