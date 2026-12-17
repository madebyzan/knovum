use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWorkspace};

#[derive(Clone, Debug)]
pub(crate) struct FrontmostApp {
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
        let Ok(pid) = i32::try_from(self.pid) else {
            return;
        };
        if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) {
            #[allow(deprecated)]
            let _ = app.activateWithOptions(NSApplicationActivationOptions::empty());
        }
    }
}

pub(super) fn capture_current() -> Option<FrontmostApp> {
    let frontmost = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    let pid = u32::try_from(frontmost.processIdentifier()).ok()?;
    if pid == 0 {
        return None;
    }
    let display_name = frontmost
        .localizedName()
        .map(|value| value.to_string())
        .or_else(|| frontmost.bundleIdentifier().map(|value| value.to_string()))?;
    Some(FrontmostApp { pid, display_name })
}
