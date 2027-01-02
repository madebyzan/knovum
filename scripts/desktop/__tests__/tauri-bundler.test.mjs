import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildPackagingConfiguration } from "../packaging/tauri-bundler.mjs";

const repository = fileURLToPath(new URL("../../../", import.meta.url));

for (const runtimePlatform of ["macos-arm64", "macos-x64", "windows-x64"]) {
  test(`${runtimePlatform}: default bundle includes core runtimes and excludes Office engines`, () => {
    const configuration = buildPackagingConfiguration(repository, { runtimePlatform, production: false });
    assert.doesNotMatch(JSON.stringify(configuration.bundle), /office-runtime|LibreOffice/iu);
    assert.ok(configuration.bundle.resources["resources/inference-runtime/"]);
    assert.ok(configuration.bundle.resources[`resources/bundled-runtime/${runtimePlatform}/`]);
    assert.equal(
      configuration.bundle.resources["resources/publish-cdp-runner.mjs"],
      "resources/publish-cdp-runner.mjs",
    );
    assert.equal(
      configuration.bundle.resources["resources/browser-extension/"],
      "resources/browser-extension/",
    );
    if (runtimePlatform.startsWith("macos-")) {
      assert.equal(
        configuration.bundle.macOS.files["Resources/resources/agent-runtime/knovum-agent"],
        "resources/agent-runtime/knovum-agent",
      );
      assert.equal(configuration.bundle.macOS.signingIdentity, "-");
    } else {
      assert.equal(
        configuration.bundle.resources["resources/agent-runtime/knovum-agent/"],
        "resources/agent-runtime/knovum-agent/",
      );
    }
  });
}
