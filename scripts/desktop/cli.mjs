import { fileURLToPath } from "node:url";

import { run as runTauriCli } from "@tauri-apps/cli";

import { buildBrowserExtension } from "../build-browser-extension.mjs";
import { syncPythonEnvironment } from "./builders/python-agent.mjs";
import { buildRustSidecars } from "./builders/rust-sidecars.mjs";
import { lockedRunnerArguments, parseDesktopOptions } from "./cli-options.mjs";
import { buildPackagingConfiguration, bundleDesktop } from "./packaging/tauri-bundler.mjs";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const [command, ...args] = process.argv.slice(2);

if (!["dev", "build"].includes(command) || args.includes("--help") || args.includes("-h")) {
  await runTauriCli(process.argv.slice(2), "node scripts/desktop/cli.mjs");
} else {
  const options = parseDesktopOptions(args, command);
  const configuration = command === "build" ? buildPackagingConfiguration(repository, options) : undefined;
  if (!options.skipDeps) {
    syncPythonEnvironment(repository, options);
  }
  const sidecars = options.skipDeps ? undefined : buildRustSidecars(repository, options);
  await buildBrowserExtension();
  if (command === "build") {
    await bundleDesktop({ repository, options, sidecars, configuration, runTauriCli });
  } else {
    await runTauriCli(["dev", ...lockedRunnerArguments(options.args)], "pnpm desktop:dev");
  }
}
