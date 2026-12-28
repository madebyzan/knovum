use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use tauri::{AppHandle, Manager};

pub(crate) const MANAGED_CHROME_PORT: u16 = 9333;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(crate) fn apply_no_window_std(cmd: &mut Command) -> &mut Command {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub(crate) fn apply_no_window_tokio(
    cmd: &mut tokio::process::Command,
) -> &mut tokio::process::Command {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub(crate) fn detect_chrome_binary() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    let candidates: Vec<PathBuf> = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ]
    .into_iter()
    .map(PathBuf::from)
    .collect();

    #[cfg(target_os = "windows")]
    let candidates: Vec<PathBuf> = {
        let mut list = vec![
            PathBuf::from(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
            PathBuf::from(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
            PathBuf::from(r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"),
        ];
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            list.push(local_app_data.join(r"Google\Chrome\Application\chrome.exe"));
            list.push(local_app_data.join(r"Microsoft\Edge\Application\msedge.exe"));
            list.push(local_app_data.join(r"BraveSoftware\Brave-Browser\Application\brave.exe"));
        }
        list
    };

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let candidates: Vec<PathBuf> = [
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/microsoft-edge",
    ]
    .into_iter()
    .map(PathBuf::from)
    .collect();

    candidates.into_iter().find(|p| p.is_file())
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
        candidates.push(
            resource_dir
                .join("resources")
                .join("publish-cdp-runner.mjs"),
        );
        candidates.push(resource_dir.join("publish-cdp-runner.mjs"));
    }
    #[cfg(debug_assertions)]
    {
        candidates.push(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("resources")
                .join("publish-cdp-runner.mjs"),
        );
    }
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

pub(crate) fn is_node_22_or_newer(path: &Path) -> bool {
    let mut cmd = Command::new(path);
    apply_no_window_std(&mut cmd);
    let Ok(out) = cmd.arg("--version").stderr(Stdio::null()).output() else {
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
    let mut candidates = vec![PathBuf::from("node")];

    #[cfg(target_os = "windows")]
    {
        candidates.push(PathBuf::from("node.exe"));
        if let Some(pf) = std::env::var_os("ProgramFiles").map(PathBuf::from) {
            candidates.push(pf.join(r"nodejs\node.exe"));
        } else {
            candidates.push(PathBuf::from(r"C:\Program Files\nodejs\node.exe"));
        }
        if let Some(pf86) = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from) {
            candidates.push(pf86.join(r"nodejs\node.exe"));
        }
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            candidates.push(local_app_data.join(r"Programs\nodejs\node.exe"));
            candidates.push(local_app_data.join(r"Volta\bin\node.exe"));
            candidates.extend(collect_versioned_node_bins(
                &local_app_data.join(r"fnm\node-versions"),
                r"installation\node.exe",
            ));
        }
        if let Some(app_data) = std::env::var_os("APPDATA").map(PathBuf::from) {
            candidates.extend(collect_versioned_node_bins(
                &app_data.join(r"fnm\node-versions"),
                r"installation\node.exe",
            ));
            candidates.extend(collect_versioned_node_bins(
                &app_data.join("nvm"),
                "node.exe",
            ));
        }
        if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
            candidates.push(profile.join(r".volta\bin\node.exe"));
            candidates.push(profile.join(r"scoop\apps\nodejs\current\node.exe"));
            candidates.push(profile.join(r"scoop\apps\nodejs-lts\current\node.exe"));
            candidates.extend(collect_versioned_node_bins(
                &profile.join(".nvm"),
                "node.exe",
            ));
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        candidates.push(PathBuf::from("/opt/homebrew/bin/node"));
        candidates.push(PathBuf::from("/usr/local/bin/node"));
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
    }

    candidates.into_iter().find(|p| is_node_22_or_newer(p))
}
