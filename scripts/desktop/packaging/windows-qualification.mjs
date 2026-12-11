import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

function findDumpbinUnder(vsRoot) {
  if (!existsSync(vsRoot)) {
    return null;
  }
  const matches = [];
  for (const year of readdirSync(vsRoot)) {
    for (const edition of readdirSync(join(vsRoot, year))) {
      const msvcRoot = join(vsRoot, year, edition, "VC/Tools/MSVC");
      if (!existsSync(msvcRoot)) {
        continue;
      }
      for (const version of readdirSync(msvcRoot)) {
        const candidate = join(msvcRoot, version, "bin/Hostx64/x64/dumpbin.exe");
        if (existsSync(candidate)) {
          matches.push(candidate);
        }
      }
    }
  }
  matches.sort();
  return matches.at(-1) ?? null;
}

function findDumpbin() {
  try {
    const found = execFileSync("where", ["dumpbin"], { encoding: "utf8" }).trim().split(/\r?\n/)[0];
    if (found && existsSync(found)) {
      return found;
    }
  } catch {
    // Fall through to standard Visual Studio installation roots.
  }
  for (const key of ["ProgramFiles", "ProgramFiles(x86)"]) {
    const base = process.env[key];
    if (!base) {
      continue;
    }
    const candidate = findDumpbinUnder(join(base, "Microsoft Visual Studio"));
    if (candidate) {
      return candidate;
    }
  }
  throw new Error("dumpbin.exe is required for Windows inference runtime qualification");
}

function collectBinaries(directory, result = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectBinaries(fullPath, result);
    } else if (/\.(dll|exe)$/i.test(entry.name)) {
      result.push(fullPath);
    }
  }
  return result;
}

function verifyBinaryImports(dumpbin, binary, root, allowed) {
  const listing = execFileSync(dumpbin, ["/dependents", binary], {
    encoding: "utf8",
    env: { ...process.env, VSLANG: "1033" },
  });
  const owner = dirname(binary);
  const missing = [];
  for (const line of listing.split(/\r?\n/)) {
    const match = /^ {4}([^ ].*\.[Dd][Ll][Ll])$/.exec(line);
    if (!match) {
      continue;
    }
    const imported = match[1];
    const lower = imported.toLowerCase();
    if (/^(api|ext)-ms-/.test(lower) || allowed.has(lower)) {
      continue;
    }
    const packaged =
      existsSync(join(owner, imported)) ||
      existsSync(join(root, imported)) ||
      existsSync(join(root, "bin", imported));
    if (!packaged) {
      missing.push(imported);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Unpackaged inference imports: ${binary}: ${missing.join(", ")}`);
  }
}

function verifyMsvcRuntimeSignatures(inferenceDirectory) {
  const binDirectory = join(inferenceDirectory, "bin");
  const runtimes = readdirSync(binDirectory)
    .filter((name) => /140.*\.dll$/i.test(name))
    .map((name) => join(binDirectory, name));
  if (runtimes.length === 0) {
    throw new Error("The licensed MSVC runtime closure is missing");
  }
  const env = { ...process.env };
  delete env.PSModulePath;
  for (const runtimePath of runtimes) {
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$ErrorActionPreference='Stop'; $s=Get-AuthenticodeSignature -LiteralPath $env:KNOVUM_SIGNATURE_VERIFY_PATH; if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation'){throw 'Invalid Microsoft runtime publisher'}",
      ],
      { env: { ...env, KNOVUM_SIGNATURE_VERIFY_PATH: runtimePath }, stdio: "inherit" },
    );
  }
}

export function verifyWindowsInferenceRuntime(repository, inferenceDirectory) {
  const dumpbin = findDumpbin();
  const allowedPath = join(repository, "src-tauri/build_support/windows-system-libraries.json");
  const allowed = new Set(JSON.parse(readFileSync(allowedPath, "utf8")));
  for (const binary of collectBinaries(inferenceDirectory)) {
    verifyBinaryImports(dumpbin, binary, inferenceDirectory, allowed);
  }
  verifyMsvcRuntimeSignatures(inferenceDirectory);
}
