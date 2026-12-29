use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const REQUIRED_ORIGINS: &[&str] = &[
    "KNOVUM_CLOUD_API_URL",
    "KNOVUM_CLOUD_ASSETS_URL",
    "KNOVUM_CLOUD_WEB_URL",
];
const OPTIONAL_VARS: &[&str] = &["KNOVUM_REGISTRY_PUBLIC_KEY"];

fn load_env_file(path: &Path, target: &mut BTreeMap<String, String>) {
    println!("cargo:rerun-if-changed={}", path.display());
    if !path.is_file() {
        return;
    }
    let iter = dotenvy::from_path_iter(path)
        .unwrap_or_else(|error| panic!("Failed to read {}: {error}", path.display()));
    for entry in iter {
        let (key, value) =
            entry.unwrap_or_else(|error| panic!("Invalid entry in {}: {error}", path.display()));
        target.insert(key, value);
    }
}

fn resolve_var(key: &str, file_vars: &BTreeMap<String, String>) -> Option<String> {
    println!("cargo:rerun-if-env-changed={key}");
    std::env::var(key)
        .ok()
        .or_else(|| file_vars.get(key).cloned())
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn main() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("manifest dir"));
    let repo_root = manifest_dir
        .parent()
        .and_then(Path::parent)
        .and_then(Path::parent)
        .expect("knovum-foundation must live under src-tauri/crates/foundation");

    let mut file_vars = BTreeMap::new();
    load_env_file(&repo_root.join(".env.example"), &mut file_vars);
    load_env_file(&repo_root.join(".env"), &mut file_vars);

    for key in REQUIRED_ORIGINS {
        let raw = resolve_var(key, &file_vars).unwrap_or_else(|| {
            panic!("Missing required config `{key}`. Define it in `.env.example`, `.env`, or the environment.")
        });
        let normalized = raw.trim_end_matches('/');
        assert!(
            !normalized.is_empty(),
            "Compile-time config `{key}` must not be empty."
        );
        println!("cargo:rustc-env={key}={normalized}");
    }

    for key in OPTIONAL_VARS {
        let value = resolve_var(key, &file_vars).unwrap_or_default();
        println!("cargo:rustc-env={key}={value}");
    }
}
