use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const VERSION: &str = "v0.0.1";

const BASE_URL: &str =
    "https://github.com/madebyzan/knovum-inference-runtime/releases/download/v0.0.1";

pub struct Asset {
    pub filename: &'static str,
    pub sha256: &'static str,
}

pub fn asset(platform: &str) -> Asset {
    match platform {
        "macos-arm64" => Asset {
            filename: "knovum-inference-runtime-v0.0.1-macos-arm64.tar.gz",
            sha256: "6f8fa37baa7cee6fdac5bb610f37b68af09a58467647eda5271d1453a1d8bec2",
        },
        "macos-x64" => Asset {
            filename: "knovum-inference-runtime-v0.0.1-macos-x64.tar.gz",
            sha256: "9ca912131a42fdc8128c16a8cf8601d04c14a01a947ddabb660596c1c852ab05",
        },
        "windows-x64" => Asset {
            filename: "knovum-inference-runtime-v0.0.1-windows-x64.zip",
            sha256: "46482e87e8b55329632b2a98ef4ee028ea8edf15df912f584b2c602854a2f7e6",
        },
        _ => panic!("Unsupported prebuilt inference platform: {platform}"),
    }
}

pub fn default_cache_dir(platform: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let base = env::var_os("LOCALAPPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let base = env::var_os("HOME").map(|home| PathBuf::from(home).join(".cache"));
    base.map(|dir| {
        dir.join("knovum")
            .join("inference-runtime")
            .join(VERSION)
            .join(platform)
    })
}

pub fn download_and_extract(platform: &str, root: &Path) {
    let asset = asset(platform);
    let url = format!("{BASE_URL}/{}", asset.filename);
    let archive = root
        .parent()
        .expect("OUT_DIR owns the runtime install tree")
        .join(asset.filename);
    if archive.exists() {
        fs::remove_file(&archive).expect("Stale prebuilt archive must be removable");
    }
    assert!(
        Command::new("curl")
            .args(["-fsSL", "--retry", "3", "--retry-delay", "2", "-o"])
            .arg(&archive)
            .arg(&url)
            .status()
            .expect("curl is required to fetch prebuilt inference runtime")
            .success(),
        "Failed to download prebuilt inference runtime from {url}"
    );
    let actual = sha256_file(&archive);
    if actual != asset.sha256 {
        let _ = fs::remove_file(&archive);
        panic!(
            "Prebuilt inference runtime SHA-256 mismatch for {}: expected {}, got {actual}",
            asset.filename, asset.sha256
        );
    }
    if root.exists() {
        fs::remove_dir_all(root).expect("Runtime directory must be replaceable");
    }
    fs::create_dir_all(root).expect("Runtime directory must be creatable");
    let tar_flag = if asset.filename.ends_with(".zip") {
        "-xf"
    } else {
        "-xzf"
    };
    assert!(
        Command::new("tar")
            .arg(tar_flag)
            .arg(&archive)
            .arg("-C")
            .arg(root)
            .status()
            .expect("tar is required to extract prebuilt inference runtime")
            .success(),
        "Failed to extract prebuilt inference runtime {}",
        asset.filename
    );
    let _ = fs::remove_file(&archive);
}

#[cfg(not(windows))]
fn sha256_file(path: &Path) -> String {
    let output = Command::new("shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()
        .expect("shasum is required to verify prebuilt inference runtime");
    assert!(output.status.success(), "shasum failed");
    String::from_utf8_lossy(&output.stdout)
        .split_whitespace()
        .next()
        .expect("shasum output must include digest")
        .to_ascii_lowercase()
}

#[cfg(windows)]
fn sha256_file(path: &Path) -> String {
    let output = Command::new("powershell.exe")
        .env_remove("PSModulePath")
        .env("KNOVUM_VERIFY_PATH", path)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-FileHash -Algorithm SHA256 -LiteralPath $env:KNOVUM_VERIFY_PATH).Hash",
        ])
        .output()
        .expect("powershell.exe is required to verify prebuilt inference runtime");
    assert!(output.status.success(), "Get-FileHash failed");
    String::from_utf8_lossy(&output.stdout)
        .trim()
        .to_ascii_lowercase()
}
