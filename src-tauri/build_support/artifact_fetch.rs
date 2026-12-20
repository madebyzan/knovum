use std::env;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

pub fn copy_tree(source: &Path, destination: &Path) -> io::Result<()> {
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

pub fn default_cache_dir(namespace: &str, version: &str, platform: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let base = env::var_os("LOCALAPPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let base = env::var_os("HOME").map(|home| PathBuf::from(home).join(".cache"));
    base.map(|dir| {
        dir.join("knovum")
            .join(namespace)
            .join(version)
            .join(platform)
    })
}

pub fn download_verified(url: &str, expected_sha256: &str, destination: &Path) {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent).expect("Download destination directory must be creatable");
    }
    if destination.exists() {
        fs::remove_file(destination).expect("Stale downloaded artifact must be removable");
    }
    assert!(
        Command::new("curl")
            .args(["-fsSL", "--retry", "3", "--retry-delay", "2", "-o"])
            .arg(destination)
            .arg(url)
            .status()
            .expect("curl is required to fetch prebuilt runtime artifacts")
            .success(),
        "Failed to download artifact from {url}"
    );
    let actual = sha256_file(destination);
    if actual != expected_sha256 {
        let _ = fs::remove_file(destination);
        panic!(
            "Artifact SHA-256 mismatch for {}: expected {expected_sha256}, got {actual}",
            destination.display()
        );
    }
}

pub fn extract_archive(archive: &Path, destination: &Path) {
    if destination.exists() {
        fs::remove_dir_all(destination).expect("Extract destination must be replaceable");
    }
    fs::create_dir_all(destination).expect("Extract destination must be creatable");
    let is_zip = archive
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"));
    let is_xz = archive
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("xz"));
    let tar_flag = if is_zip {
        "-xf"
    } else if is_xz {
        "-xJf"
    } else {
        "-xzf"
    };
    assert!(
        Command::new("tar")
            .arg(tar_flag)
            .arg(archive)
            .arg("-C")
            .arg(destination)
            .status()
            .expect("tar is required to extract prebuilt runtime artifacts")
            .success(),
        "Failed to extract archive {}",
        archive.display()
    );
}

#[cfg(not(windows))]
pub fn sha256_file(path: &Path) -> String {
    let output = Command::new("shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()
        .expect("shasum is required to verify runtime artifacts");
    assert!(output.status.success(), "shasum failed");
    String::from_utf8_lossy(&output.stdout)
        .split_whitespace()
        .next()
        .expect("shasum output must include digest")
        .to_ascii_lowercase()
}

#[cfg(windows)]
pub fn sha256_file(path: &Path) -> String {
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
        .expect("powershell.exe is required to verify runtime artifacts");
    assert!(output.status.success(), "Get-FileHash failed");
    String::from_utf8_lossy(&output.stdout)
        .trim()
        .to_ascii_lowercase()
}
