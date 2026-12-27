use std::path::{Path, PathBuf};

use crate::SandboxStatus;
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

fn find_bwrap() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("PATH") {
        if let Some(found) = std::env::split_paths(&path)
            .map(|dir| dir.join("bwrap"))
            .find(|candidate| candidate.is_file())
        {
            return Some(found);
        }
    }
    ["/usr/bin/bwrap", "/bin/bwrap"]
        .into_iter()
        .map(PathBuf::from)
        .find(|candidate| candidate.is_file())
}

pub(super) fn probe_status() -> SandboxStatus {
    if find_bwrap().is_some() {
        SandboxStatus::Enforced {
            backend: "linux-bwrap".to_owned(),
        }
    } else {
        SandboxStatus::Unavailable {
            reason: "bubblewrap (bwrap) was not found in PATH".to_owned(),
        }
    }
}

pub(super) fn wrap_command(
    executable: &Path,
    args: &[String],
    workspace: &Path,
    env: &[(String, String)],
) -> AppResult<(PathBuf, Vec<String>)> {
    let bwrap = find_bwrap().ok_or_else(|| {
        AppError::new(
            AppErrorCode::AgentUnavailable,
            "Refusing to spawn external agent: Linux bubblewrap (bwrap) is unavailable",
        )
    })?;
    let mut wrapped = vec![
        "--die-with-parent".to_owned(),
        "--unshare-pid".to_owned(),
        "--clearenv".to_owned(),
        "--ro-bind".to_owned(),
        "/".to_owned(),
        "/".to_owned(),
        "--dev".to_owned(),
        "/dev".to_owned(),
        "--proc".to_owned(),
        "/proc".to_owned(),
        "--tmpfs".to_owned(),
        "/tmp".to_owned(),
        "--bind".to_owned(),
        workspace.to_string_lossy().into_owned(),
        workspace.to_string_lossy().into_owned(),
    ];
    let ro_dir = workspace.join("ro");
    if ro_dir.exists() {
        let ro_str = ro_dir.to_string_lossy().into_owned();
        wrapped.extend(["--ro-bind".to_owned(), ro_str.clone(), ro_str]);
    }
    if let Ok(home) = std::env::var("HOME") {
        for sensitive in [
            ".ssh",
            ".gnupg",
            ".aws",
            ".kube",
            ".config/gh",
            ".docker",
            ".netrc",
            ".npmrc",
            ".local/share/com.zand.knovum",
            ".config/com.zand.knovum",
        ] {
            let candidate = Path::new(&home).join(sensitive);
            if candidate.is_dir() {
                wrapped.extend([
                    "--tmpfs".to_owned(),
                    candidate.to_string_lossy().into_owned(),
                ]);
            } else if candidate.is_file() {
                wrapped.extend([
                    "--ro-bind".to_owned(),
                    "/dev/null".to_owned(),
                    candidate.to_string_lossy().into_owned(),
                ]);
            }
        }
    }
    for xdg_var in ["XDG_DATA_HOME", "XDG_CONFIG_HOME"] {
        if let Ok(base) = std::env::var(xdg_var) {
            let candidate = Path::new(&base).join("com.zand.knovum");
            if candidate.is_dir() {
                wrapped.extend([
                    "--tmpfs".to_owned(),
                    candidate.to_string_lossy().into_owned(),
                ]);
            } else if candidate.is_file() {
                wrapped.extend([
                    "--ro-bind".to_owned(),
                    "/dev/null".to_owned(),
                    candidate.to_string_lossy().into_owned(),
                ]);
            }
        }
    }
    let mut has_npm_cache = false;
    for (key, value) in env {
        if key == "TMPDIR" {
            // Always direct temp files to the writable sandbox `/tmp` tmpfs so agents never hit EROFS.
            continue;
        }
        if key == "npm_config_cache" {
            has_npm_cache = true;
        }
        wrapped.extend(["--setenv".to_owned(), key.clone(), value.clone()]);
    }
    wrapped.extend([
        "--setenv".to_owned(),
        "TMPDIR".to_owned(),
        "/tmp".to_owned(),
    ]);
    if !has_npm_cache {
        wrapped.extend([
            "--setenv".to_owned(),
            "npm_config_cache".to_owned(),
            "/tmp/knovum-npm-cache".to_owned(),
        ]);
    }
    wrapped.push("--".to_owned());
    wrapped.push(executable.to_string_lossy().into_owned());
    wrapped.extend(args.iter().cloned());
    Ok((bwrap, wrapped))
}
