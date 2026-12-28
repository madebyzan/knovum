use std::{future::Future, path::PathBuf, process::Stdio};

use serde::Serialize;
use tauri::AppHandle;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};

use super::{
    chrome_env::{
        apply_no_window_tokio, detect_chrome_binary, managed_profile_dir,
        resolve_cdp_runner_script, resolve_node_binary, MANAGED_CHROME_PORT,
    },
    staging::staging_directory,
};

pub(crate) struct CdpRunnerInputs {
    pub chrome: PathBuf,
    pub runner: PathBuf,
    pub node: PathBuf,
    pub profile: PathBuf,
    pub job_file: PathBuf,
}

#[derive(Clone, Copy, Eq, PartialEq)]
pub(crate) enum RunnerStdinMode {
    Null,
    Piped,
}

pub(crate) enum CdpLineAction {
    Continue,
    WriteStdin(String),
    Terminal,
}

pub(crate) async fn prepare_launch_inputs<T: Serialize + Send + 'static>(
    app: &AppHandle,
    file_name: String,
    job: T,
    context_label: &'static str,
) -> Result<CdpRunnerInputs, String> {
    let app_handle = app.clone();
    crate::foundation::blocking::run(move || {
        let chrome = detect_chrome_binary()
            .ok_or_else(|| format!("Chrome/Edge/Brave not found for {context_label}"))?;
        let runner = resolve_cdp_runner_script(&app_handle).ok_or_else(|| {
            "Bundled publish-cdp-runner.mjs not found; run pnpm build:browser-extension".to_owned()
        })?;
        let node = resolve_node_binary()
            .ok_or_else(|| format!("Node.js >= 22 runtime not found for {context_label}"))?;
        let profile = managed_profile_dir(&app_handle)?;
        let job_file = staging_directory(&app_handle)?.join(file_name);
        let serialized = serde_json::to_string(&job).map_err(|e| e.to_string())?;
        std::fs::write(&job_file, serialized).map_err(|e| e.to_string())?;
        Ok(CdpRunnerInputs {
            chrome,
            runner,
            node,
            profile,
            job_file,
        })
    })
    .await
}

pub(crate) async fn run_cdp_process<F, Fut>(
    inputs: CdpRunnerInputs,
    stdin_mode: RunnerStdinMode,
    exit_label: &str,
    mut on_line: F,
) -> Result<(), String>
where
    F: FnMut(String) -> Fut,
    Fut: Future<Output = CdpLineAction>,
{
    let mut cmd = tokio::process::Command::new(&inputs.node);
    apply_no_window_tokio(&mut cmd);
    cmd.arg(&inputs.runner)
        .arg(&inputs.job_file)
        .env("KNOVUM_CHROME_BIN", &inputs.chrome)
        .env("KNOVUM_CHROME_PROFILE", &inputs.profile)
        .env("KNOVUM_CDP_PORT", MANAGED_CHROME_PORT.to_string())
        .stdin(match stdin_mode {
            RunnerStdinMode::Null => Stdio::null(),
            RunnerStdinMode::Piped => Stdio::piped(),
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(err) => {
            let _ = tokio::fs::remove_file(&inputs.job_file).await;
            return Err(err.to_string());
        }
    };

    let mut stdin = child.stdin.take();
    let stderr_handle = child.stderr.take().map(|mut err_pipe| {
        tauri::async_runtime::spawn(async move {
            let mut buf = String::new();
            let _ = err_pipe.read_to_string(&mut buf).await;
            buf
        })
    });

    let mut saw_terminal = false;
    if let Some(stdout) = child.stdout.take() {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            match on_line(line).await {
                CdpLineAction::Continue => {}
                CdpLineAction::WriteStdin(payload) => {
                    if let Some(writer) = stdin.as_mut() {
                        let _ = writer.write_all(payload.as_bytes()).await;
                        let _ = writer.flush().await;
                    }
                }
                CdpLineAction::Terminal => {
                    saw_terminal = true;
                }
            }
        }
    }
    let status = child.wait().await.ok();
    let _ = tokio::fs::remove_file(&inputs.job_file).await;
    if saw_terminal {
        return Ok(());
    }
    let stderr_text = match stderr_handle {
        Some(handle) => handle.await.unwrap_or_default().trim().to_owned(),
        None => String::new(),
    };
    if !stderr_text.is_empty() {
        Err(stderr_text)
    } else {
        Err(format!(
            "{exit_label} exited unexpectedly ({:?})",
            status.and_then(|s| s.code())
        ))
    }
}
