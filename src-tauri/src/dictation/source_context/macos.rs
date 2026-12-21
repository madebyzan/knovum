use objc2_app_kit::NSWorkspace;

pub(super) fn active_application_name() -> Option<String> {
    let frontmost = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    let localized = frontmost.localizedName().map(|value| value.to_string());
    let bundle_id = frontmost.bundleIdentifier().map(|value| value.to_string());
    localized
        .or(bundle_id)
        .map(|name| name.trim().to_owned())
        .filter(|name| !name.is_empty())
}
