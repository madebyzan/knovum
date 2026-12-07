use std::{collections::HashMap, path::PathBuf};

use crate::spaces::package::AssetIndex;
use tokio_util::sync::CancellationToken;

pub(super) fn verify_assets(
    target_by_entry: &HashMap<String, (PathBuf, bool)>,
    index: &[AssetIndex],
    cancellation: &CancellationToken,
) -> Result<(), crate::foundation::app_error::AppError> {
    for asset in index {
        super::super::super::control::check(cancellation)?;
        let (path, directory) = target_by_entry
            .get(&asset.token)
            .ok_or("Package asset target is missing")?;
        if (*directory && !path.is_dir()) || (!*directory && !path.is_file()) {
            return Err("Space package asset did not materialize".into());
        }
        let expected = asset
            .source_revision
            .as_deref()
            .ok_or("Space package asset digest is missing")?;
        if crate::foundation::file_revision::content_revision_cancellable(path, || {
            super::super::super::control::check(cancellation)
        })? != expected
        {
            return Err(
                "Space package asset content does not match its SHA-256 sourceRevision".into(),
            );
        }
    }
    Ok(())
}
