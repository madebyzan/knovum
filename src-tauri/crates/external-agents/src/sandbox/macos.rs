use std::path::{Path, PathBuf};

use crate::SandboxStatus;
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

const SANDBOX_EXEC: &str = "/usr/bin/sandbox-exec";
const ENV_BIN: &str = "/usr/bin/env";

pub(super) fn probe_status() -> SandboxStatus {
    if Path::new(SANDBOX_EXEC).is_file() {
        SandboxStatus::Enforced {
            backend: "macos-seatbelt".to_owned(),
        }
    } else {
        SandboxStatus::Unavailable {
            reason: "macOS sandbox-exec binary is missing".to_owned(),
        }
    }
}

pub(super) fn wrap_command(
    executable: &Path,
    args: &[String],
    workspace: &Path,
    env: &[(String, String)],
) -> AppResult<(PathBuf, Vec<String>)> {
    if !Path::new(SANDBOX_EXEC).is_file() {
        return Err(AppError::new(
            AppErrorCode::AgentUnavailable,
            "Refusing to spawn external agent: macOS Seatbelt sandbox-exec is unavailable",
        ));
    }
    let home = std::env::var("HOME").unwrap_or_default();
    let profile = seatbelt_profile(&home, workspace);
    let mut wrapped_args = vec![
        "-p".to_owned(),
        profile,
        ENV_BIN.to_owned(),
        "-i".to_owned(),
    ];
    for (key, value) in env {
        wrapped_args.push(format!("{key}={value}"));
    }
    wrapped_args.push("--".to_owned());
    wrapped_args.push(executable.to_string_lossy().into_owned());
    wrapped_args.extend(args.iter().cloned());
    Ok((PathBuf::from(SANDBOX_EXEC), wrapped_args))
}

/// Generates a macOS Seatbelt profile that protects SSH/cloud/Keychain credentials and Knovum's
/// local SQLite Vault while permitting read-only access to `workspace/ro` and writes to `workspace/stage`.
pub(super) fn seatbelt_profile(home: &str, workspace: &Path) -> String {
    let mut rules = String::from("(version 1)\n(allow default)\n");
    let home = home.trim_end_matches('/');
    if !home.is_empty() {
        for sensitive_dir in [
            ".ssh",
            ".gnupg",
            ".aws",
            ".kube",
            ".config/gh",
            ".docker",
            "Library/Keychains",
            "Library/Cookies",
            "Library/Application Support/com.zand.knovum",
        ] {
            let escaped = escape_sb(&format!("{home}/{sensitive_dir}"));
            rules.push_str(&format!(
                "(deny file-read* file-write* (subpath \"{escaped}\"))\n"
            ));
        }
        for sensitive_file in [".netrc", ".npmrc"] {
            let escaped = escape_sb(&format!("{home}/{sensitive_file}"));
            rules.push_str(&format!(
                "(deny file-read* file-write* (literal \"{escaped}\"))\n"
            ));
        }
    }
    let ro_dir = escape_sb(&workspace.join("ro").to_string_lossy());
    rules.push_str(&format!("(deny file-write* (subpath \"{ro_dir}\"))\n"));
    rules
}

fn escape_sb(raw: &str) -> String {
    raw.replace('\\', "\\\\").replace('"', "\\\"")
}
