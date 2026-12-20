use std::collections::HashSet;

use objc2_app_kit::NSWorkspace;
use objc2_foundation::NSString;

use crate::ExternalAgentKind;
use knovum_foundation::app_error::AppResult;

pub(crate) fn detect() -> AppResult<HashSet<ExternalAgentKind>> {
    let workspace = NSWorkspace::sharedWorkspace();
    let mut installed = HashSet::new();
    for agent in super::super::catalog::AGENTS {
        let Some(client) = &agent.desktop_client else {
            continue;
        };
        for identifier in client.bundle_identifiers {
            let identifier = NSString::from_str(identifier);
            let url = workspace.URLForApplicationWithBundleIdentifier(&identifier);
            let path = url.and_then(|url| url.path());
            if path.is_some_and(|path| std::path::Path::new(&path.to_string()).is_dir()) {
                installed.insert(agent.descriptor.kind);
                break;
            }
        }
    }
    Ok(installed)
}
