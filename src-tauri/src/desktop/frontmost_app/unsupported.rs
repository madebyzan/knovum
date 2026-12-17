#[derive(Clone, Debug)]
pub(crate) struct FrontmostApp {
    display_name: String,
}

impl FrontmostApp {
    pub(crate) fn pid(&self) -> u32 {
        0
    }

    pub(crate) fn display_name(&self) -> &str {
        &self.display_name
    }

    pub(crate) fn restore_focus(&self) {}
}

pub(super) fn capture_current() -> Option<FrontmostApp> {
    None
}
