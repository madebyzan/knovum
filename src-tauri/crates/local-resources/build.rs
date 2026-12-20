use std::{fs, path::PathBuf};

fn main() {
    println!("cargo:rustc-check-cfg=cfg(knovum_supported_desktop)");
    let os = std::env::var("CARGO_CFG_TARGET_OS").expect("Cargo target OS");
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").expect("Cargo target architecture");
    if matches!(
        (os.as_str(), arch.as_str()),
        ("macos", "aarch64" | "x86_64") | ("windows", "x86_64")
    ) {
        println!("cargo:rustc-cfg=knovum_supported_desktop");
    }

    std::env::var_os("DEP_KNOVUM_MEDIA_LIBRARIES_DIRECTORY")
        .expect("Cargo must prepare qualified FFmpeg");

    embed_inference_manifest();
}

fn embed_inference_manifest() {
    let directory = PathBuf::from(
        std::env::var_os("DEP_KNOVUM_INFERENCE_LIBRARIES_DIRECTORY")
            .expect("Cargo must build the compiled inference dependency"),
    );
    let path = if std::env::var_os("CARGO_CFG_DEBUG_ASSERTIONS").is_some() {
        directory.join("inference-runtime-manifest.json")
    } else {
        PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap())
            .join("../../resources/inference-runtime/inference-runtime-manifest.json")
    };
    println!("cargo:rerun-if-changed={}", path.display());
    let manifest = fs::read(&path)
        .expect("Distribution builds require compiled resources assembled by pnpm package");
    let value: serde_json::Value =
        serde_json::from_slice(&manifest).expect("Compiled manifest must be JSON");
    assert_eq!(value["schemaVersion"], 1);
    let target = match std::env::var("TARGET").unwrap().as_str() {
        "aarch64-apple-darwin" => "macos-arm64",
        "x86_64-apple-darwin" => "macos-x64",
        "x86_64-pc-windows-msvc" => "windows-x64",
        "x86_64-unknown-linux-gnu" => "linux-x64",
        other => panic!("Unsupported compiled target: {other}"),
    };
    assert_eq!(
        value["target"], target,
        "Compiled resources must match the Cargo target"
    );
    fs::write(
        PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("inference-runtime-manifest.json"),
        manifest,
    )
    .unwrap();
}
