import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const FEATURE_AREAS = [
  "Spaces & Canvas",
  "AI & Agents",
  "Local Access & Connectors",
  "Editor & Reading",
  "Media & Speech",
  "macOS & Windows",
  "Other",
];

const AREA_BY_LOWER = new Map(FEATURE_AREAS.map((area) => [area.toLowerCase(), area]));
const BREAKING_TAGS = new Set(["breaking", "breaking change", "breaking changes"]);
const BUG_TAGS = new Set(["bug", "fix", "bug fix", "bug fixes"]);

function classifyBullet(rawBullet) {
  const tagMatch = /^\[([^\]]+)\]\s*(.+)$/u.exec(rawBullet);
  const tag = tagMatch ? tagMatch[1].trim().toLowerCase() : "";
  const text = (tagMatch ? tagMatch[2] : rawBullet).trim();
  if (BREAKING_TAGS.has(tag)) return { section: "Breaking Changes", area: null, text };
  if (tag === "security") return { section: "Security", area: null, text };
  if (BUG_TAGS.has(tag) || /^Fixed\b/u.test(text)) return { section: "Bug Fixes", area: null, text };
  return { section: "Features", area: AREA_BY_LOWER.get(tag) ?? "Other", text };
}

export function extractPrReleaseNotes(prBody) {
  if (!prBody) return [];
  const cleaned = prBody.replace(/<!--[\s\S]*?-->/gu, "");
  const headerMatch = /^##\s+Release notes\s*$/imu.exec(cleaned);
  if (!headerMatch) return [];

  const afterHeader = cleaned.slice(headerMatch.index + headerMatch[0].length);
  const nextHeading = /\r?\n##\s/u.exec(afterHeader);
  const block = nextHeading ? afterHeader.slice(0, nextHeading.index) : afterHeader;
  const lines = block
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0 || (lines.length === 1 && /^n\/a$/iu.test(lines[0]))) return [];
  return lines
    .filter((line) => line.startsWith("- "))
    .map((line) => classifyBullet(line.slice(2).trim()))
    .filter((entry) => Boolean(entry.text));
}

function formatAttribution(pr, repository, maintainer) {
  const url = pr.url || `https://github.com/${repository}/pull/${pr.number}`;
  const link = `[#${pr.number}](${url})`;
  const author = pr.author?.login ?? pr.author;
  if (author && author !== maintainer && !String(author).endsWith("[bot]")) {
    return `(${link}; thanks [${author}](https://github.com/${author}))`;
  }
  return `(${link})`;
}

function appendFeatureSections(out, featuresByArea) {
  const populated = FEATURE_AREAS.filter((area) => (featuresByArea.get(area)?.length ?? 0) > 0);
  if (populated.length === 0) return;
  out.push("## Features", "");
  for (const area of populated) {
    out.push(`### ${area}`, "");
    for (const line of featuresByArea.get(area)) out.push(`- ${line}`);
    out.push("");
  }
}

function appendSimpleSection(out, title, items) {
  if (items.length === 0) return;
  out.push(`## ${title}`, "");
  for (const line of items) out.push(`- ${line}`);
  out.push("");
}

function collectPrBuckets({ repository, prs, maintainer }) {
  const buckets = new Map([
    ["Breaking Changes", []],
    ["Bug Fixes", []],
    ["Security", []],
  ]);
  const featuresByArea = new Map(FEATURE_AREAS.map((area) => [area, []]));
  for (const pr of prs) {
    const attribution = formatAttribution(pr, repository, maintainer);
    for (const entry of extractPrReleaseNotes(pr.body)) {
      const formatted = `${entry.text} ${attribution}`;
      if (entry.section === "Features") featuresByArea.get(entry.area).push(formatted);
      else buckets.get(entry.section).push(formatted);
    }
  }
  return { buckets, featuresByArea };
}

export function composeReleaseNotes({
  repository,
  tag,
  previousTag = "",
  prs,
  maintainer = repository?.split("/")[0] ?? "madebyzan",
}) {
  const { buckets, featuresByArea } = collectPrBuckets({ repository, prs, maintainer });
  const out = [];
  appendSimpleSection(out, "Breaking Changes", buckets.get("Breaking Changes"));
  appendFeatureSections(out, featuresByArea);
  appendSimpleSection(out, "Bug Fixes", buckets.get("Bug Fixes"));
  appendSimpleSection(out, "Security", buckets.get("Security"));

  const body = out.join("\n").trim();
  const updaterNotes = body ? `${body}\n` : "";
  const githubParts = [];
  if (body) githubParts.push(body);
  if (previousTag) {
    githubParts.push(`**Full Changelog**: https://github.com/${repository}/compare/${previousTag}...${tag}`);
  }
  return { updaterNotes, githubNotes: githubParts.length > 0 ? `${githubParts.join("\n\n")}\n` : "" };
}

export function stripGitHubFooter(releaseBody) {
  return releaseBody.replace(/\n+\*\*Full Changelog\*\*:[^\n]*\s*$/u, "").trim();
}

export function syncUpdaterManifest({ releaseBody, latestJsonPath, checksumsPath }) {
  const manifest = JSON.parse(readFileSync(latestJsonPath, "utf8"));
  manifest.notes = stripGitHubFooter(releaseBody);
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  writeFileSync(latestJsonPath, serialized, "utf8");
  if (!checksumsPath) return manifest;

  const digest = createHash("sha256").update(serialized).digest("hex");
  const lines = readFileSync(checksumsPath, "utf8")
    .trim()
    .split(/\r?\n/u)
    .map((line) => (line.endsWith("  latest.json") ? `${digest}  latest.json` : line));
  writeFileSync(checksumsPath, `${lines.join("\n")}\n`, "utf8");
  return manifest;
}

function fetchMergedPrs(root, previousTag) {
  const args = ["pr", "list", "--state", "merged", "--base", "main", "--limit", "200"];
  if (previousTag) {
    const sinceDate = execFileSync("git", ["log", "-1", "--format=%cI", previousTag], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    args.push("--search", `merged:>=${sinceDate}`);
  }
  args.push("--json", "number,url,author,body");
  return JSON.parse(execFileSync("gh", args, { cwd: root, encoding: "utf8" }));
}

function runGenerateCommand(root, values) {
  const prs = fetchMergedPrs(root, values["previous-tag"] ?? "");
  const rendered = composeReleaseNotes({
    repository: values.repository,
    tag: values.tag,
    previousTag: values["previous-tag"] ?? "",
    prs,
  });
  if (values["github-out"]) writeFileSync(values["github-out"], rendered.githubNotes, "utf8");
  if (values["updater-out"]) writeFileSync(values["updater-out"], rendered.updaterNotes, "utf8");
  if (!values["github-out"] && !values["updater-out"]) process.stdout.write(rendered.githubNotes);
}

function runSyncCommand(_root, values) {
  const releaseBody = readFileSync(values["body-file"], "utf8");
  syncUpdaterManifest({
    releaseBody,
    latestJsonPath: values["latest-json"],
    checksumsPath: values.checksums,
  });
}

const CLI_COMMANDS = {
  generate: runGenerateCommand,
  "sync-updater": runSyncCommand,
};

function runCli() {
  const [command, ...rest] = process.argv.slice(2);
  const handler = CLI_COMMANDS[command];
  if (!handler) {
    throw new Error("Usage: node scripts/release/release-notes.mjs <generate|sync-updater> [options]");
  }
  const { values } = parseArgs({
    args: rest,
    options: {
      repository: { type: "string" },
      tag: { type: "string" },
      "previous-tag": { type: "string" },
      "github-out": { type: "string" },
      "updater-out": { type: "string" },
      "body-file": { type: "string" },
      "latest-json": { type: "string" },
      checksums: { type: "string" },
    },
    strict: true,
  });
  handler(fileURLToPath(new URL("../../", import.meta.url)), values);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
