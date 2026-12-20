#[path = "../../build_support/artifact_fetch.rs"]
mod artifact_fetch;
#[path = "build_support/qualification.rs"]
mod qualification;
#[path = "build_support/supplier.rs"]
mod supplier;

use std::fs;
use std::path::{Path, PathBuf};

fn executable_name(windows: bool) -> &'static str {
    if windows {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    }
}

fn try_restore_cache(cache_dir: &Path, root: &Path, windows: bool) -> bool {
    let required = [
        format!("bin/{}", executable_name(windows)),
        format!("notices/{}", supplier::LICENSE_FILENAME),
        "build-evidence/ffmpeg-version.txt".to_owned(),
        "build-evidence/ffmpeg-buildconf.txt".to_owned(),
    ];
    if !required.iter().all(|rel| cache_dir.join(rel).is_file()) {
        return false;
    }
    if root.exists() {
        fs::remove_dir_all(root).expect("Cached media runtime tree must be replaceable");
    }
    artifact_fetch::copy_tree(cache_dir, root).expect("Cached media runtime copy must succeed");
    true
}

fn save_cache(root: &Path, cache_dir: &Path) {
    if cache_dir.exists() {
        fs::remove_dir_all(cache_dir).expect("Media cache directory must be replaceable");
    }
    artifact_fetch::copy_tree(root, cache_dir).expect("Media runtime cache save must succeed");
}

fn install_media(out_dir: &Path, root: &Path, platform: &str, windows: bool) {
    let spec = supplier::supplier(platform);
    let archive = out_dir.join(if platform == "linux-x64" {
        "ffmpeg.tar.xz"
    } else {
        "ffmpeg.zip"
    });
    let staging = out_dir.join("supplier");
    artifact_fetch::download_verified(spec.url, spec.sha256, &archive);
    artifact_fetch::extract_archive(&archive, &staging);

    if root.exists() {
        fs::remove_dir_all(root).expect("Media runtime tree must be replaceable");
    }
    let bin_dir = root.join("bin");
    let notices_dir = root.join("notices");
    fs::create_dir_all(&bin_dir).unwrap();
    fs::create_dir_all(&notices_dir).unwrap();

    let executable = bin_dir.join(executable_name(windows));
    fs::copy(staging.join(spec.entry), &executable)
        .expect("Extracted FFmpeg binary must be copyable");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&executable, fs::Permissions::from_mode(0o755)).unwrap();
    }

    artifact_fetch::download_verified(
        supplier::LICENSE_URL,
        supplier::LICENSE_SHA256,
        &notices_dir.join(supplier::LICENSE_FILENAME),
    );
    for notice in spec.remote_notices {
        artifact_fetch::download_verified(
            notice.url,
            notice.sha256,
            &notices_dir.join(notice.filename),
        );
    }
    for notice in spec.archive_notices {
        fs::copy(
            staging.join(notice.entry),
            notices_dir.join(notice.filename),
        )
        .expect("Extracted FFmpeg notice must be copyable");
    }

    qualification::verify(root, &executable, windows, spec.version_prefix);
    let _ = fs::remove_file(&archive);
    let _ = fs::remove_dir_all(&staging);
}

fn main() {
    println!("cargo:rerun-if-changed=build_support/qualification.rs");
    println!("cargo:rerun-if-changed=build_support/supplier.rs");
    println!("cargo:rerun-if-changed=../../build_support/artifact_fetch.rs");
    println!("cargo:rerun-if-changed=../../build_support/windows-system-libraries.json");
    println!("cargo:rerun-if-env-changed=KNOVUM_MEDIA_CACHE_DIR");
    let triple = std::env::var("TARGET").unwrap();
    let platform = match triple.as_str() {
        "aarch64-apple-darwin" => "macos-arm64",
        "x86_64-apple-darwin" => "macos-x64",
        "x86_64-pc-windows-msvc" => "windows-x64",
        "x86_64-unknown-linux-gnu" => "linux-x64",
        other => panic!("Unsupported media target: {other}"),
    };
    let out_dir = PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    let root = out_dir.join("runtime");
    let windows = triple.contains("windows");
    let cache_dir = std::env::var_os("KNOVUM_MEDIA_CACHE_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            artifact_fetch::default_cache_dir("media-runtime", supplier::VERSION, platform)
        });
    let restored = cache_dir
        .as_deref()
        .is_some_and(|dir| try_restore_cache(dir, &root, windows));
    if !restored {
        install_media(&out_dir, &root, platform, windows);
        if let Some(dir) = cache_dir.as_deref() {
            save_cache(&root, dir);
        }
    }
    println!(
        "cargo:rustc-env=KNOVUM_MEDIA_LIBRARIES_DIRECTORY={}",
        root.display()
    );
    println!("cargo::metadata=directory={}", root.display());
}
