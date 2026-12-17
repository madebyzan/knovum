use std::{
    path::PathBuf,
    time::{Duration, Instant},
};

use serde_json::{json, Value};

use super::{
    output::{self, Captured, Exit, Finished, MAX_OUTPUT_BYTES},
    prepare, SandboxBoundaries,
};

/// A directory under the build's target directory, not the system temporary directory, because a
/// confined command may write temporary directories and a test must see where it may not.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Self {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target/shell-tests")
            .join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&root).expect("scratch directory");
        Self(root)
    }

    fn workspace(&self) -> PathBuf {
        self.0.join("workspace")
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn text(response: &Value) -> &str {
    response["content"][0]["text"]
        .as_str()
        .expect("text content")
}

async fn run(scratch: &Scratch, command: &str, timeout_seconds: u64) -> Value {
    run_with_boundaries(
        scratch,
        SandboxBoundaries::default(),
        command,
        timeout_seconds,
    )
    .await
}

async fn run_with_boundaries(
    scratch: &Scratch,
    boundaries: SandboxBoundaries,
    command: &str,
    timeout_seconds: u64,
) -> Value {
    prepare(
        scratch.workspace(),
        boundaries,
        json!({"command": command, "timeout_seconds": timeout_seconds}),
    )
    .expect("valid command")
    .execute(Duration::from_secs(600))
    .await
    .expect("command ran")
}

#[cfg(unix)]
const WRITE_MARKER: &str = "echo knovum > made.txt";
#[cfg(windows)]
const WRITE_MARKER: &str = "Set-Content -Path made.txt -Value knovum -Encoding ascii";

#[test]
fn a_command_needs_a_command_line_and_a_bounded_timeout() {
    for arguments in [
        json!({}),
        json!({"command": ""}),
        json!({"command": "ls", "timeout_seconds": 0}),
        json!({"command": "ls", "timeout_seconds": 601}),
        json!({"command": "ls", "cwd": "/"}),
    ] {
        assert!(
            prepare(
                PathBuf::from("workspace"),
                SandboxBoundaries::default(),
                arguments.clone()
            )
            .is_err(),
            "{arguments} was accepted"
        );
    }
    assert!(prepare(
        PathBuf::from("workspace"),
        SandboxBoundaries::default(),
        json!({"command": "ls"})
    )
    .is_ok());
}

#[test]
fn only_a_confined_command_runs_without_the_users_approval() {
    let expected = if cfg!(target_os = "macos") {
        crate::extensions::contracts::McpToolPolicy::Allow
    } else {
        crate::extensions::contracts::McpToolPolicy::Confirm
    };
    assert_eq!(super::policy(), expected);
    let instructions = super::instructions();
    assert!(instructions.contains(super::TOOL_NAME));
    assert!(instructions.contains(super::platform::SYSTEM));
}

#[test]
fn output_keeps_errors_apart_and_says_how_the_command_ended() {
    let finished = Finished {
        output: Captured::of("done\n", "warning\n"),
        exit: Exit::Code(2),
    };
    let response = output::tool_response(&finished, Duration::from_secs(5));
    assert_eq!(text(&response), "done\n\n[stderr] warning\n\nExit code: 2");
    assert_eq!(response["isError"], false, "a failing command still ran");
    let silent = Finished {
        output: Captured::of("", ""),
        exit: Exit::Code(0),
    };
    assert_eq!(
        text(&output::tool_response(&silent, Duration::from_secs(5))),
        "<no output>"
    );
}

#[test]
fn output_past_the_limit_is_cut_on_a_character_and_says_so() {
    let finished = Finished {
        output: Captured::of(&"é".repeat(MAX_OUTPUT_BYTES), ""),
        exit: Exit::Code(0),
    };
    let response = output::tool_response(&finished, Duration::from_secs(5));
    let (kept, notice) = text(&response)
        .split_once("\n\n... Output truncated")
        .expect("truncation notice");
    assert!(kept.len() <= MAX_OUTPUT_BYTES);
    assert!(kept.chars().all(|character| character == 'é'));
    assert!(notice.contains(&MAX_OUTPUT_BYTES.to_string()));
}

#[tokio::test]
async fn a_command_runs_in_its_working_directory_and_reports_how_it_ended() {
    let scratch = Scratch::new();
    let written = run(&scratch, WRITE_MARKER, 60).await;
    assert_eq!(written["isError"], false, "{written}");
    let marker = std::fs::read_to_string(scratch.workspace().join("made.txt")).expect("marker");
    assert_eq!(marker.trim(), "knovum");
    let failed = run(&scratch, "exit 3", 60).await;
    assert!(text(&failed).ends_with("Exit code: 3"), "{failed}");
}

#[tokio::test]
async fn a_command_that_outlives_its_timeout_is_stopped() {
    let scratch = Scratch::new();
    let started = Instant::now();
    let stopped = run(&scratch, "sleep 30", 1).await;
    assert!(started.elapsed() < Duration::from_secs(15));
    assert_eq!(stopped["isError"], true);
    assert!(
        text(&stopped).contains("stopped after 1 seconds"),
        "{stopped}"
    );
}

#[cfg(unix)]
#[tokio::test]
async fn every_process_a_command_started_ends_with_it() {
    let scratch = Scratch::new();
    let started = Instant::now();
    let finished = run(&scratch, "sleep 30 & echo started", 60).await;
    assert!(
        started.elapsed() < Duration::from_secs(15),
        "a background process kept the command open"
    );
    assert_eq!(text(&finished).trim(), "started");
}

/// Cargo hands a test its `CARGO_*` variables at run time, as Knovum's process carries keys and
/// tokens of its own: none may reach a command.
#[cfg(unix)]
#[tokio::test]
async fn a_command_sees_none_of_knovums_own_environment() {
    let (name, _) = std::env::vars()
        .find(|(name, value)| name.starts_with("CARGO_") && !value.is_empty())
        .expect("cargo sets CARGO_* variables for a test");
    let scratch = Scratch::new();
    let probed = run(&scratch, &format!("echo \"[${{{name}}}]\""), 60).await;
    assert_eq!(text(&probed).trim(), "[]", "{name} reached the command");
}

#[cfg(target_os = "macos")]
#[tokio::test]
async fn a_confined_command_writes_only_its_working_directory() {
    let scratch = Scratch::new();
    let outside = scratch.0.join("outside.txt");
    run(
        &scratch,
        &format!("echo in > inside.txt; echo out > '{}'", outside.display()),
        60,
    )
    .await;
    assert!(scratch.workspace().join("inside.txt").exists());
    assert!(
        !outside.exists(),
        "Seatbelt let a command write outside its working directory"
    );
}

#[cfg(target_os = "macos")]
#[tokio::test]
async fn a_confined_command_cannot_read_app_config_or_sibling_app_data() {
    let scratch = Scratch::new();
    let app_config = scratch.0.join("app-config");
    let app_data = scratch.0.join("app-data");
    let workspace = app_data.join("workspaces/conv-1");
    std::fs::create_dir_all(&app_config).unwrap();
    std::fs::create_dir_all(&workspace).unwrap();
    let secrets = app_config.join("secrets.db");
    let sibling = app_data.join("other-space.txt");
    let own = workspace.join("input.txt");
    std::fs::write(&secrets, "TOP_SECRET_API_KEY").unwrap();
    std::fs::write(&sibling, "OTHER_SPACE_DATA").unwrap();
    std::fs::write(&own, "OWN_WORKSPACE_DATA").unwrap();

    let boundaries = SandboxBoundaries {
        app_config_dir: Some(app_config),
        app_data_dir: Some(app_data),
    };
    let read_own = prepare(
        workspace.clone(),
        boundaries.clone(),
        json!({"command": "cat input.txt", "timeout_seconds": 60}),
    )
    .unwrap()
    .execute(Duration::from_secs(60))
    .await
    .unwrap();
    assert_eq!(text(&read_own).trim(), "OWN_WORKSPACE_DATA");

    let read_secrets = prepare(
        workspace.clone(),
        boundaries.clone(),
        json!({"command": format!("cat '{}'", secrets.display()), "timeout_seconds": 60}),
    )
    .unwrap()
    .execute(Duration::from_secs(60))
    .await
    .unwrap();
    assert!(
        !text(&read_secrets).contains("TOP_SECRET_API_KEY"),
        "Seatbelt leaked secrets.db: {read_secrets}"
    );

    let read_sibling = prepare(
        workspace,
        boundaries,
        json!({"command": format!("cat '{}'", sibling.display()), "timeout_seconds": 60}),
    )
    .unwrap()
    .execute(Duration::from_secs(60))
    .await
    .unwrap();
    assert!(
        !text(&read_sibling).contains("OTHER_SPACE_DATA"),
        "Seatbelt leaked sibling app_data file: {read_sibling}"
    );
}
