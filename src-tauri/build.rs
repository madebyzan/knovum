mod build_support;

#[path = "src/foundation/tauri_commands.rs"]
mod tauri_commands;

fn main() {
    for source in [
        "src/spaces/db/migrations",
        "src/extensions/migrations",
        "src/local_gateway/migrations",
        "src/ai/usage/migrations",
        "src/secrets/migrations",
        "src/foundation/tauri_commands.rs",
        "src/spaces/command_registry/declarations.rs",
    ] {
        println!("cargo:rerun-if-changed={source}");
    }
    println!("cargo:rerun-if-changed=../package.json");
    println!("cargo:rerun-if-env-changed=KNOVUM_ANALYTICS_ENDPOINT");
    println!("cargo:rustc-check-cfg=cfg(knovum_supported_desktop)");
    let os = std::env::var("CARGO_CFG_TARGET_OS").expect("Cargo target OS");
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").expect("Cargo target architecture");
    if matches!(
        (os.as_str(), arch.as_str()),
        ("macos", "aarch64" | "x86_64") | ("windows", "x86_64")
    ) {
        println!("cargo:rustc-cfg=knovum_supported_desktop");
    }
    build_support::media::configure();
    build_support::python_runtime::embed_manifest();
    build_support::inference_runtime::embed_manifest();
    let spaces_commands = build_support::spaces::commands();
    let mut attributes = tauri_build::Attributes::new();
    for spec in tauri_commands::NON_SPACES_PLUGINS {
        let mut plugin = tauri_build::InlinedPlugin::new().commands(spec.commands);
        if spec.allow_all_default {
            plugin =
                plugin.default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands);
        }
        attributes = attributes.plugin(spec.name, plugin);
    }
    attributes = attributes.plugin(
        "spaces",
        tauri_build::InlinedPlugin::new()
            .commands(spaces_commands)
            .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
    );
    tauri_build::try_build(attributes).expect("failed to build Tauri application manifest");

    // tauri-build gives only binaries the Common-Controls v6 manifest (rustc-link-arg-bins), so the
    // knovum_lib unit-test binary binds comctl32 v5.82 and dies at startup with 0xc0000139 on rfd's
    // TaskDialogIndirect import. No cargo link-arg scope reaches that lib test binary without also
    // reaching the binaries, where a second copy of tauri's resource.lib fails to link (CVT1100
    // duplicate VERSION resource). Delay-loading comctl32 is a duplicate-safe flag that defers the
    // v6-only import until a dialog is shown, which unit tests never do; binaries keep their
    // manifest, so the shipped app still resolves comctl32 v6 on first use. /DELAYLOAD resolves
    // imports through __delayLoadHelper2, which only delayimp.lib provides.
    if os == "windows" {
        println!("cargo:rustc-link-arg=/DELAYLOAD:comctl32.dll");
        println!("cargo:rustc-link-arg=/DEFAULTLIB:delayimp.lib");
    }
}
