use std::path::Path;

use tokio::process::{Child, Command};

use super::super::SandboxBoundaries;
use crate::foundation::subprocess::process_tree::ProcessTree;

pub(in super::super) const fn confined() -> bool {
    true
}
pub(in super::super) const SYSTEM: &str = "macOS";
pub(in super::super) const SHELL: &str = "zsh";

/// The variables a command inherits. Everything else in Knovum's environment — provider keys,
/// tokens, the user's other secrets — stays out, as deepagents' `inherit_env=False` keeps it out.
pub(in super::super) const INHERITED: &[&str] = &[
    "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "TZ",
];

/// Sensitive user paths denied to sandboxed commands on macOS so indirect prompt injection
/// cannot read SSH/cloud/keychain credentials or Knovum's own databases and other Spaces.
const SENSITIVE_HOME_SUBPATHS: &[&str] = &[
    ".ssh",
    ".aws",
    ".gnupg",
    ".kube",
    ".docker",
    "Library/Keychains",
    "Library/Cookies",
];

const SENSITIVE_HOME_LITERALS: &[&str] = &[".npmrc", ".netrc", ".git-credentials", ".pypirc"];

pub(super) fn shell(
    workspace: &Path,
    boundaries: &SandboxBoundaries,
    command_line: &str,
) -> Result<Command, String> {
    let profile = build_seatbelt_profile(boundaries)?;
    let mut command = Command::new("/usr/bin/sandbox-exec");
    command
        .arg("-p")
        .arg(profile)
        .arg("-D")
        .arg(parameter("WORKSPACE", workspace)?)
        .arg("-D")
        .arg(parameter("TEMPORARY", &std::env::temp_dir())?)
        .args(["/bin/zsh", "-c", command_line]);
    Ok(command)
}

pub(super) fn spawn_in_process_tree(mut command: Command) -> Result<(Child, ProcessTree), String> {
    command.process_group(0);
    let child = command
        .spawn()
        .map_err(|error| format!("command-start-failed: {error}"))?;
    let tree = ProcessTree::new(&child)?;
    Ok((child, tree))
}

/// Reads system binaries/libraries and the working directory, denies Knovum's internal
/// config/data directories (outside the working directory) and sensitive credential paths,
/// writes only the working directory, temporary directories and terminal devices, and reaches no
/// network. Of the rules that match, the last one decides.
fn build_seatbelt_profile(boundaries: &SandboxBoundaries) -> Result<String, String> {
    let mut full_deny_rules = Vec::new();
    let mut data_deny_rules = Vec::new();
    if let Some(dir) = &boundaries.app_config_dir {
        for resolved in resolve_rule_paths(dir) {
            full_deny_rules.push(format!("    (subpath \"{}\")", sbpl_escape(&resolved)?));
        }
    }
    if let Some(dir) = &boundaries.app_data_dir {
        // Conversation workspaces live beneath `app_data_dir`: deny reading data and xattrs
        // (blocking `secrets.db`, `spaces.db`, and directory listings) while keeping parent
        // `file-read-metadata` traversable so `getcwd`/`realpath` inside `WORKSPACE` succeed.
        for resolved in resolve_rule_paths(dir) {
            data_deny_rules.push(format!("    (subpath \"{}\")", sbpl_escape(&resolved)?));
        }
    }
    if let Some(home) = std::env::var_os("HOME").map(std::path::PathBuf::from) {
        for rel in SENSITIVE_HOME_SUBPATHS {
            for resolved in resolve_rule_paths(&home.join(rel)) {
                full_deny_rules.push(format!("    (subpath \"{}\")", sbpl_escape(&resolved)?));
            }
        }
        for rel in SENSITIVE_HOME_LITERALS {
            for resolved in resolve_rule_paths(&home.join(rel)) {
                full_deny_rules.push(format!("    (literal \"{}\")", sbpl_escape(&resolved)?));
            }
        }
    }
    let mut deny_block = String::new();
    if !full_deny_rules.is_empty() {
        deny_block.push_str(&format!(
            "(deny file-read*\n{}\n)\n",
            full_deny_rules.join("\n")
        ));
    }
    if !data_deny_rules.is_empty() {
        deny_block.push_str(&format!(
            "(deny file-read-data file-read-xattr\n{}\n)\n",
            data_deny_rules.join("\n")
        ));
    }
    Ok(format!(
        r##"(version 1)
(allow default)
(deny network*)
(deny file-write*)
{deny_block}(allow file-read* file-read-data file-read-xattr
    (subpath (param "WORKSPACE")))
(allow file-write*
    (subpath (param "WORKSPACE"))
    (subpath (param "TEMPORARY"))
    (subpath "/private/tmp")
    (literal "/dev/null")
    (literal "/dev/zero")
    (literal "/dev/tty")
    (literal "/dev/dtracehelper")
    (regex #"^/dev/fd/[0-9]+$"))
"##
    ))
}

fn resolve_rule_paths(path: &Path) -> Vec<String> {
    let mut paths = Vec::new();
    if let Some(raw) = path.to_str() {
        paths.push(raw.to_owned());
    }
    if let Ok(canonical) = std::fs::canonicalize(path) {
        if let Some(text) = canonical.to_str() {
            if !paths.iter().any(|existing| existing == text) {
                paths.push(text.to_owned());
            }
        }
    } else if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
        if let Ok(canonical_parent) = std::fs::canonicalize(parent) {
            let joined = canonical_parent.join(name);
            if let Some(text) = joined.to_str() {
                if !paths.iter().any(|existing| existing == text) {
                    paths.push(text.to_owned());
                }
            }
        }
    }
    paths
}

fn sbpl_escape(value: &str) -> Result<String, String> {
    if value.contains(['\0', '\n', '\r']) {
        return Err("Sandbox path contains an unsupported control character".into());
    }
    Ok(value.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Seatbelt matches the paths a process really touches, so a directory is named by its real path
/// (`/var/folders/…` is `/private/var/folders/…`).
fn parameter(name: &str, directory: &Path) -> Result<String, String> {
    let real = std::fs::canonicalize(directory).map_err(|error| error.to_string())?;
    let real = real.to_str().ok_or("command-directory-not-unicode")?;
    Ok(format!("{name}={real}"))
}
