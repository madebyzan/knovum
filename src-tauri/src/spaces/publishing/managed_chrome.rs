use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};

use super::{
    clipboard_bridge,
    contracts::{PublishDeliveryChannel, PublishDispatchStatus, PublishFailureCategory},
    dispatch_queue::{apply_job_report, PublishJobReport, QueuedPublishJob},
    platform::SocialPlatformId,
};

pub(crate) const MANAGED_CHROME_PORT: u16 = 9333;

pub(crate) fn detect_chrome_binary() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    let candidates: &[&str] = &[
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
    #[cfg(target_os = "windows")]
    let candidates: &[&str] = &[
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
    ];
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let candidates: &[&str] = &[
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/microsoft-edge",
    ];

    candidates.iter().map(PathBuf::from).find(|p| p.is_file())
}

pub(crate) fn managed_profile_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("publish-chrome-profile");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub(crate) fn resolve_cdp_runner_script(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("publish-cdp-runner.mjs"));
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("publish-cdp-runner.mjs"),
    );
    candidates.into_iter().find(|p| p.is_file())
}

fn collect_versioned_node_bins(dir: &Path, suffix: &str) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut paths: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path().join(suffix))
        .filter(|p| p.is_file())
        .collect();
    paths.sort();
    paths.reverse();
    paths
}

fn is_node_22_or_newer(path: &Path) -> bool {
    let Ok(out) = Command::new(path)
        .arg("--version")
        .stderr(Stdio::null())
        .output()
    else {
        return false;
    };
    if !out.status.success() {
        return false;
    }
    let ver = String::from_utf8_lossy(&out.stdout);
    let major = ver
        .trim()
        .trim_start_matches('v')
        .split('.')
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    major >= 22
}

pub(crate) fn resolve_node_binary() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from("node"),
        PathBuf::from("/opt/homebrew/bin/node"),
        PathBuf::from("/usr/local/bin/node"),
    ];
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        candidates.extend(collect_versioned_node_bins(
            &home.join(".fnm/node-versions"),
            "installation/bin/node",
        ));
        candidates.extend(collect_versioned_node_bins(
            &home.join("Library/Application Support/fnm/node-versions"),
            "installation/bin/node",
        ));
        candidates.extend(collect_versioned_node_bins(
            &home.join(".local/share/fnm/node-versions"),
            "installation/bin/node",
        ));
        candidates.extend(collect_versioned_node_bins(
            &home.join(".nvm/versions/node"),
            "bin/node",
        ));
        candidates.push(home.join(".volta/bin/node"));
        candidates.push(home.join(".asdf/shims/node"));
        candidates.push(home.join(".local/share/mise/shims/node"));
    }
    candidates.into_iter().find(|p| is_node_22_or_newer(p))
}

pub(crate) fn open_login_tab(app: &AppHandle, platform_id: SocialPlatformId) -> Result<(), String> {
    let chrome = detect_chrome_binary().ok_or_else(|| {
        "No Chromium-based browser (Chrome/Edge/Brave) was found on this machine".to_owned()
    })?;
    let profile = managed_profile_dir(app)?;
    let url = platform_id.compose_url(None, false);
    Command::new(chrome)
        .arg(format!("--user-data-dir={}", profile.display()))
        .arg(format!("--remote-debugging-port={MANAGED_CHROME_PORT}"))
        .arg("--remote-debugging-address=127.0.0.1")
        .arg("--no-first-run")
        .arg("--no-default-browser-check")
        .arg("--window-size=1440,960")
        .arg(&url)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Failed to launch managed Chrome: {e}"))?;
    Ok(())
}

#[derive(serde::Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(crate) enum RunnerEvent {
    Report {
        report: PublishJobReport,
    },
    ClipboardWrite {
        id: String,
        html: Option<String>,
        plain_text: String,
    },
    ClipboardRestore {
        id: String,
    },
}

struct LaunchInputs {
    chrome: PathBuf,
    runner: PathBuf,
    node: PathBuf,
    profile: PathBuf,
    job_file: PathBuf,
}

fn prepare_launch_inputs(app: &AppHandle, job: &QueuedPublishJob) -> Result<LaunchInputs, String> {
    let chrome = detect_chrome_binary()
        .ok_or_else(|| "Chrome/Edge/Brave not found for dedicated Chrome publishing".to_owned())?;
    let runner = resolve_cdp_runner_script(app).ok_or_else(|| {
        "Bundled publish-cdp-runner.mjs not found; run pnpm build:publish-extension".to_owned()
    })?;
    let node = resolve_node_binary().ok_or_else(|| {
        "Node.js >= 22 runtime not found for dedicated Chrome publishing".to_owned()
    })?;
    let profile = managed_profile_dir(app)?;
    let job_file =
        super::assets::staging_directory(app)?.join(format!("job-{}.json", job.record_id));
    let serialized = serde_json::to_string(job).map_err(|e| e.to_string())?;
    fs::write(&job_file, serialized).map_err(|e| e.to_string())?;
    Ok(LaunchInputs {
        chrome,
        runner,
        node,
        profile,
        job_file,
    })
}

async fn fail_managed_job(app: &AppHandle, record_id: &str, message: String) {
    let _ = apply_job_report(
        app,
        record_id,
        PublishDeliveryChannel::ManagedChromeCdp,
        PublishJobReport {
            status: PublishDispatchStatus::Failed,
            failure_category: Some(PublishFailureCategory::DriverOffline),
            diagnostics: Vec::new(),
            screenshot_base64: None,
            step_message: Some(message.clone()),
            external_url: None,
            error_message: Some(message),
        },
    )
    .await;
}

async fn send_ack(stdin: &mut Option<tokio::process::ChildStdin>, id: &str, ok: bool) {
    let Some(writer) = stdin.as_mut() else {
        return;
    };
    let payload = format!("{{\"id\":{},\"ok\":{ok}}}\n", serde_json::json!(id));
    let _ = writer.write_all(payload.as_bytes()).await;
    let _ = writer.flush().await;
}

async fn handle_runner_line(
    app: &AppHandle,
    record_id: &str,
    line: &str,
    stdin: &mut Option<tokio::process::ChildStdin>,
) -> bool {
    let event = match serde_json::from_str::<RunnerEvent>(line) {
        Ok(ev) => ev,
        Err(err) => {
            log::warn!("publish cdp runner emitted unparseable line: {err}");
            return false;
        }
    };
    match event {
        RunnerEvent::Report { report } => {
            let terminal = report.status.is_terminal();
            let _ = apply_job_report(
                app,
                record_id,
                PublishDeliveryChannel::ManagedChromeCdp,
                report,
            )
            .await;
            terminal
        }
        RunnerEvent::ClipboardWrite {
            id,
            html,
            plain_text,
        } => {
            let res = crate::foundation::blocking::run(move || {
                clipboard_bridge::stage_rich_clipboard(html.as_deref(), &plain_text)
            })
            .await;
            send_ack(stdin, &id, res.is_ok()).await;
            false
        }
        RunnerEvent::ClipboardRestore { id } => {
            let res =
                crate::foundation::blocking::run(clipboard_bridge::restore_previous_clipboard)
                    .await;
            send_ack(stdin, &id, res.is_ok()).await;
            false
        }
    }
}

pub(crate) fn spawn_managed_cdp_job(app: AppHandle, job: QueuedPublishJob) {
    tauri::async_runtime::spawn(async move {
        let inputs = match prepare_launch_inputs(&app, &job) {
            Ok(inputs) => inputs,
            Err(err) => {
                fail_managed_job(&app, &job.record_id, err).await;
                return;
            }
        };
        let mut child = match tokio::process::Command::new(&inputs.node)
            .arg(&inputs.runner)
            .arg(&inputs.job_file)
            .env("KNOVUM_CHROME_BIN", &inputs.chrome)
            .env("KNOVUM_CHROME_PROFILE", &inputs.profile)
            .env("KNOVUM_CDP_PORT", MANAGED_CHROME_PORT.to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(child) => child,
            Err(err) => {
                let _ = fs::remove_file(&inputs.job_file);
                fail_managed_job(&app, &job.record_id, err.to_string()).await;
                return;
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
                if handle_runner_line(&app, &job.record_id, &line, &mut stdin).await {
                    saw_terminal = true;
                }
            }
        }
        let status = child.wait().await.ok();
        let _ = fs::remove_file(&inputs.job_file);
        if !saw_terminal {
            let stderr_text = match stderr_handle {
                Some(h) => h.await.unwrap_or_default().trim().to_owned(),
                None => String::new(),
            };
            let msg = if !stderr_text.is_empty() {
                stderr_text
            } else {
                format!(
                    "Chrome publish runner exited unexpectedly ({:?})",
                    status.and_then(|s| s.code())
                )
            };
            fail_managed_job(&app, &job.record_id, msg).await;
        }
    });
}
