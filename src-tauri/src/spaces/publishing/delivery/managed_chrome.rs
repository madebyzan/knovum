use std::process::{Command, Stdio};
use std::sync::{Arc, OnceLock};

use tauri::AppHandle;
use tokio::sync::Mutex;

use super::super::chrome::cdp_runner::{
    prepare_launch_inputs, run_cdp_process, CdpLineAction, RunnerStdinMode,
};
use super::super::chrome::clipboard_bridge;
use super::super::chrome::env::{
    apply_no_window_std, detect_chrome_binary, managed_profile_dir, MANAGED_CHROME_PORT,
};
use super::super::contracts::{
    PublishDeliveryChannel, PublishDispatchStatus, PublishFailureCategory,
};
use super::super::platform::SocialPlatformId;
use super::super::queue::job::QueuedPublishJob;
use super::job_report::{apply_job_report, PublishJobReport};

pub(crate) fn open_login_tab(app: &AppHandle, platform_id: SocialPlatformId) -> Result<(), String> {
    let chrome = detect_chrome_binary().ok_or_else(|| {
        "No Chromium-based browser (Chrome/Edge/Brave) was found on this machine".to_owned()
    })?;
    let profile = managed_profile_dir(app)?;
    let url = platform_id.compose_url(None, false);
    let mut cmd = Command::new(chrome);
    apply_no_window_std(&mut cmd);
    cmd.arg(format!("--user-data-dir={}", profile.display()))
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

fn format_ack(id: &str, ok: bool) -> String {
    format!("{{\"id\":{},\"ok\":{ok}}}\n", serde_json::json!(id))
}

async fn handle_runner_line(app: &AppHandle, record_id: &str, line: &str) -> CdpLineAction {
    let event = match serde_json::from_str::<RunnerEvent>(line) {
        Ok(ev) => ev,
        Err(err) => {
            log::warn!("publish cdp runner emitted unparseable line: {err}");
            return CdpLineAction::Continue;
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
            if terminal {
                CdpLineAction::Terminal
            } else {
                CdpLineAction::Continue
            }
        }
        RunnerEvent::ClipboardWrite {
            id,
            html,
            plain_text,
        } => {
            let job_id = record_id.to_owned();
            let res = crate::foundation::blocking::run(move || {
                clipboard_bridge::stage_rich_clipboard(&job_id, html.as_deref(), &plain_text)
            })
            .await;
            CdpLineAction::WriteStdin(format_ack(&id, res.is_ok()))
        }
        RunnerEvent::ClipboardRestore { id } => {
            let job_id = record_id.to_owned();
            let res = crate::foundation::blocking::run(move || {
                clipboard_bridge::restore_previous_clipboard(&job_id)
            })
            .await;
            CdpLineAction::WriteStdin(format_ack(&id, res.is_ok()))
        }
    }
}

/// Serializes managed Chrome CDP jobs in FIFO order so batch dispatches never contend on the
/// single managed Chrome user-data-dir profile or host OS clipboard.
static MANAGED_CHROME_DISPATCH_LOCK: OnceLock<Arc<Mutex<()>>> = OnceLock::new();

fn managed_chrome_dispatch_lock() -> Arc<Mutex<()>> {
    Arc::clone(MANAGED_CHROME_DISPATCH_LOCK.get_or_init(|| Arc::new(Mutex::new(()))))
}

pub(crate) fn spawn_managed_cdp_job(app: AppHandle, job: QueuedPublishJob) {
    tauri::async_runtime::spawn(async move {
        let _serial_guard = managed_chrome_dispatch_lock().lock_owned().await;
        let record_id = job.record_id.clone();
        let inputs = match prepare_launch_inputs(
            &app,
            format!("job-{record_id}.json"),
            job,
            "dedicated Chrome publishing",
        )
        .await
        {
            Ok(inputs) => inputs,
            Err(err) => {
                fail_managed_job(&app, &record_id, err).await;
                return;
            }
        };

        let app_ref = &app;
        let rec_id = record_id.as_str();
        let result = run_cdp_process(
            inputs,
            RunnerStdinMode::Piped,
            "Chrome publish runner",
            |line| async move { handle_runner_line(app_ref, rec_id, &line).await },
        )
        .await;

        clipboard_bridge::clear_job_stash(&record_id);
        if let Err(msg) = result {
            fail_managed_job(&app, &record_id, msg).await;
        }
    });
}
