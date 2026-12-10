#[path = "../../build_support/cmake_install.rs"]
mod cmake_install;
#[path = "build_support/layout.rs"]
mod layout;
#[path = "build_support/prebuilt.rs"]
mod prebuilt;
#[path = "build_support/relocation/mod.rs"]
mod relocation;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

fn copy_tree(source: &Path, destination: &Path) -> io::Result<()> {
    fs::create_dir_all(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&from, &to)?;
        } else {
            fs::copy(&from, &to)?;
        }
    }
    Ok(())
}

fn try_restore_cache(cache_dir: &Path, root: &Path, windows: bool) -> bool {
    if !cache_dir.join("inference-runtime-manifest.json").is_file() {
        return false;
    }
    let Ok(files) = layout::inventory(cache_dir) else {
        return false;
    };
    if layout::require_libraries(&files, windows).is_err() {
        return false;
    }
    if root.exists() {
        fs::remove_dir_all(root).expect("Cached runtime tree must be replaceable");
    }
    copy_tree(cache_dir, root).expect("Cached inference runtime copy must succeed");
    true
}

fn save_cache(root: &Path, cache_dir: &Path) {
    if cache_dir.exists() {
        fs::remove_dir_all(cache_dir).expect("Inference cache directory must be replaceable");
    }
    copy_tree(root, cache_dir).expect("Inference runtime cache save must succeed");
}

fn build_from_source(target: &str, platform: &str, root: &Path, manifest_path: &Path) {
    cmake_install::install(target, platform, root);
    relocation::materialize(root, root)
        .expect("Compiled install aliases must remain inside their owner");
    if manifest_path.exists() {
        fs::remove_file(manifest_path).unwrap();
    }
    let files =
        layout::inventory(root).expect("Compiled install must contain bounded regular files");
    layout::require_libraries(&files, target.contains("windows"))
        .expect("Compiled supplier inventory must be complete");
    if target.contains("apple") {
        relocation::relocate(root, &files)
            .expect("Compiled libraries must resolve only packaged/system dependencies");
        for file in files
            .iter()
            .filter(|p| p.ends_with(".dylib") || p.ends_with(".so"))
        {
            assert!(
                Command::new("codesign")
                    .args(["--force", "--sign", "-"])
                    .arg(root.join(file))
                    .status()
                    .unwrap()
                    .success(),
                "Compiled ad-hoc signing failed"
            );
        }
    }
    assert!(
        Command::new("cmake")
            .arg(format!("-DROOT={}", root.display()))
            .arg(format!("-DTARGET_PLATFORM={platform}"))
            .args(["-P", "cmake/manifest.cmake"])
            .status()
            .unwrap()
            .success(),
        "Inference runtime manifest generation failed"
    );
}

fn install_prebuilt(target: &str, platform: &str, root: &Path, manifest_path: &Path) {
    prebuilt::download_and_extract(platform, root);
    assert!(
        manifest_path.is_file(),
        "Prebuilt inference runtime must include inference-runtime-manifest.json"
    );
    let files =
        layout::inventory(root).expect("Prebuilt install must contain bounded regular files");
    layout::require_libraries(&files, target.contains("windows"))
        .expect("Prebuilt supplier inventory must be complete");
}

fn main() {
    println!("cargo:rerun-if-changed=cmake");
    println!("cargo:rerun-if-changed=../../build_support/windows-system-libraries.json");
    println!("cargo:rerun-if-changed=build_support");
    println!("cargo:rerun-if-changed=../../build_support/cmake_install.rs");
    println!("cargo:rerun-if-env-changed=KNOVUM_INFERENCE_CACHE_DIR");
    println!("cargo:rerun-if-env-changed=KNOVUM_INFERENCE_FROM_SOURCE");
    let target = std::env::var("TARGET").unwrap();
    let platform = match target.as_str() {
        "aarch64-apple-darwin" => "macos-arm64",
        "x86_64-apple-darwin" => "macos-x64",
        "x86_64-pc-windows-msvc" => "windows-x64",
        _ => panic!("Unsupported inference target: {target}"),
    };
    let root = PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("runtime");
    let manifest_path = root.join("inference-runtime-manifest.json");
    let from_source = std::env::var_os("KNOVUM_INFERENCE_FROM_SOURCE")
        .is_some_and(|value| !value.is_empty() && value != "0");
    let cache_dir = std::env::var_os("KNOVUM_INFERENCE_CACHE_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            if from_source {
                None
            } else {
                prebuilt::default_cache_dir(platform)
            }
        });
    let restored = !from_source
        && cache_dir
            .as_deref()
            .is_some_and(|dir| try_restore_cache(dir, &root, target.contains("windows")));
    if !restored {
        if from_source {
            build_from_source(&target, platform, &root, &manifest_path);
        } else {
            install_prebuilt(&target, platform, &root, &manifest_path);
        }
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
