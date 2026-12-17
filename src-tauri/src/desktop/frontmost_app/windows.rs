use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        SetForegroundWindow,
    },
};

#[derive(Clone, Debug)]
pub(crate) struct FrontmostApp {
    hwnd: isize,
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
        let hwnd = HWND(self.hwnd as *mut core::ffi::c_void);
        if !hwnd.0.is_null() {
            unsafe {
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }
}

pub(super) fn capture_current() -> Option<FrontmostApp> {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.0.is_null() {
        return None;
    }
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pid == 0 {
        return None;
    }
    let display_name = window_title(hwnd).unwrap_or_else(|| format!("PID {pid}"));
    Some(FrontmostApp {
        hwnd: hwnd.0 as isize,
        pid,
        display_name,
    })
}

fn window_title(hwnd: HWND) -> Option<String> {
    let length = unsafe { GetWindowTextLengthW(hwnd) };
    if length <= 0 {
        return None;
    }
    let mut buffer = vec![0_u16; length as usize + 1];
    let read = unsafe { GetWindowTextW(hwnd, &mut buffer) };
    (read > 0).then(|| String::from_utf16_lossy(&buffer[..read as usize]))
}
