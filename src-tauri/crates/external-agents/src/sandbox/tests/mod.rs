use std::path::Path;

use super::{build_scrubbed_env, probe_status, wrap_command};
use crate::SandboxStatus;

#[test]
fn scrubbed_env_forwards_path_and_explicit_extras_only() {
    let env = build_scrubbed_env(
        "/usr/bin:/bin",
        &[
            ("CODEX_PATH".to_owned(), "/usr/local/bin/codex".to_owned()),
            ("LD_PRELOAD".to_owned(), "/tmp/evil.so".to_owned()),
            (
                "DYLD_INSERT_LIBRARIES".to_owned(),
                "/tmp/evil.dylib".to_owned(),
            ),
            ("NODE_OPTIONS".to_owned(), "--require=/tmp/x".to_owned()),
            ("BAD=KEY".to_owned(), "1".to_owned()),
        ],
    );
    assert!(env.iter().any(|(k, v)| k == "PATH" && v == "/usr/bin:/bin"));
    assert!(env
        .iter()
        .any(|(k, v)| k == "CODEX_PATH" && v == "/usr/local/bin/codex"));
    assert!(!env.iter().any(|(k, _)| k == "OPENAI_API_KEY"));
    assert!(!env.iter().any(|(k, _)| k == "LD_PRELOAD"));
    assert!(!env.iter().any(|(k, _)| k == "DYLD_INSERT_LIBRARIES"));
    assert!(!env.iter().any(|(k, _)| k == "NODE_OPTIONS"));
    assert!(!env.iter().any(|(k, _)| k == "BAD=KEY"));
}

#[test]
fn sandbox_probe_reports_backend_and_wraps_command() {
    let workspace = std::env::temp_dir().join(format!("knovum-sb-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(workspace.join("ro")).unwrap();
    let status = probe_status();
    if matches!(status, SandboxStatus::Enforced { .. }) {
        let (cmd, args) = wrap_command(
            Path::new("/usr/bin/true"),
            &["--flag".to_owned()],
            &workspace,
            &[("PATH".to_owned(), "/usr/bin".to_owned())],
        )
        .expect("enforced sandbox must wrap command");
        assert!(!cmd.as_os_str().is_empty());
        assert!(!args.is_empty());
        #[cfg(target_os = "macos")]
        {
            let run_status = std::process::Command::new(&cmd)
                .args(&args)
                .status()
                .expect("wrapped macOS sandbox command must spawn");
            assert!(
                run_status.success(),
                "wrapped macOS sandbox command failed with {run_status}: {cmd:?} {args:?}"
            );
        }
    }
    let _ = std::fs::remove_dir_all(&workspace);
}

#[cfg(target_os = "macos")]
#[test]
fn macos_seatbelt_profile_blocks_sensitive_directories_and_ro_writes() {
    let profile = super::macos::seatbelt_profile("/Users/alice/", Path::new("/tmp/ws"));
    assert!(profile.contains("(subpath \"/Users/alice/.ssh\")"));
    assert!(profile.contains("(subpath \"/Users/alice/Library/Keychains\")"));
    assert!(profile.contains("(subpath \"/Users/alice/Library/Cookies\")"));
    assert!(profile.contains("(subpath \"/Users/alice/.config/gh\")"));
    assert!(profile.contains("(literal \"/Users/alice/.netrc\")"));
    assert!(profile.contains("(literal \"/Users/alice/.npmrc\")"));
    assert!(profile.contains("(deny file-write* (subpath \"/tmp/ws/ro\"))"));
    assert!(!profile.contains("//"));
}
