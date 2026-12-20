#[path = "../../build_support/artifact_fetch.rs"]
mod artifact_fetch;
#[path = "build_support/layout.rs"]
mod layout;
#[path = "build_support/prebuilt.rs"]
mod prebuilt;

use std::fs;
use std::path::{Path, PathBuf};

fn try_restore_cache(cache_dir: &Path, root: &Path, target: &str) -> bool {
    if !cache_dir.join("inference-runtime-manifest.json").is_file() {
        return false;
    }
    let Ok(files) = layout::inventory(cache_dir) else {
        return false;
    };
    if layout::require_libraries(&files, target).is_err() {
        return false;
    }
    if root.exists() {
        fs::remove_dir_all(root).expect("Cached runtime tree must be replaceable");
    }
    artifact_fetch::copy_tree(cache_dir, root).expect("Cached inference runtime copy must succeed");
    true
}

fn save_cache(root: &Path, cache_dir: &Path) {
    if cache_dir.exists() {
        fs::remove_dir_all(cache_dir).expect("Inference cache directory must be replaceable");
    }
    artifact_fetch::copy_tree(root, cache_dir).expect("Inference runtime cache save must succeed");
}

fn main() {
    println!("cargo:rerun-if-changed=build_support");
    println!("cargo:rerun-if-changed=../../build_support/artifact_fetch.rs");
    println!("cargo:rerun-if-env-changed=KNOVUM_INFERENCE_CACHE_DIR");
    println!("cargo:rerun-if-env-changed=KNOVUM_INFERENCE_RUNTIME_BASE_URL");
    let target = std::env::var("TARGET").unwrap();
    let platform = match target.as_str() {
        "aarch64-apple-darwin" => "macos-arm64",
        "x86_64-apple-darwin" => "macos-x64",
        "x86_64-pc-windows-msvc" => "windows-x64",
        "x86_64-unknown-linux-gnu" => "linux-x64",
        _ => panic!("Unsupported inference target: {target}"),
    };
    let root = PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("runtime");
    let manifest_path = root.join("inference-runtime-manifest.json");
    let cache_dir = std::env::var_os("KNOVUM_INFERENCE_CACHE_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            artifact_fetch::default_cache_dir("inference-runtime", prebuilt::VERSION, platform)
        });
    let restored = cache_dir
        .as_deref()
        .is_some_and(|dir| try_restore_cache(dir, &root, &target));
    if !restored {
        prebuilt::install_prebuilt_archive(platform, &root);
        assert!(
            manifest_path.is_file(),
            "Prebuilt inference runtime must include inference-runtime-manifest.json"
        );
        let files =
            layout::inventory(&root).expect("Prebuilt install must contain bounded regular files");
        layout::require_libraries(&files, &target)
            .expect("Prebuilt supplier inventory must be complete");
        if let Some(dir) = cache_dir.as_deref() {
            save_cache(&root, dir);
        }
    }
    println!(
        "cargo:rustc-env=KNOVUM_INFERENCE_LIBRARIES_DIRECTORY={}",
        root.display()
    );
    println!("cargo::metadata=directory={}", root.display());
    println!("cargo::metadata=manifest={}", manifest_path.display());
    fs::write(
        PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("directory.txt"),
        root.to_str().unwrap(),
    )
    .unwrap();
}
