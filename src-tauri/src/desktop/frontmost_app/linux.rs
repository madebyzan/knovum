use std::process::Command;

#[derive(Clone, Debug)]
pub(crate) struct FrontmostApp {
    window_id: String,
    pid: u32,
    display_name: String,
}

impl FrontmostApp {
    pub(crate) fn pid(&self) -> u32 {
        self.pid
    }

    pub(crate) fn display_name(&self) -> &str {
        &self.display_name
    }

    pub(crate) fn restore_focus(&self) {
        let _ = Command::new("xdotool")
            .args(["windowactivate", &self.window_id])
            .status();
    }
}

pub(super) fn capture_current() -> Option<FrontmostApp> {
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        return None;
    }
    let window_id = run_single("getactivewindow")?;
    let pid = run_pair("getactivewindow", "getwindowpid")?.parse().ok()?;
    let display_name =
        run_pair("getactivewindow", "getwindowname").unwrap_or_else(|| format!("PID {pid}"));
    Some(FrontmostApp {
        window_id,
        pid,
        display_name,
    })
}

fn run_pair(first: &str, second: &str) -> Option<String> {
    let output = Command::new("xdotool")
        .args([first, second])
        .output()
        .ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

fn run_single(command: &str) -> Option<String> {
    let output = Command::new("xdotool").arg(command).output().ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
}
