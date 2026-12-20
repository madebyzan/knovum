use tauri::{AppHandle, Runtime};

use crate::foundation::job_registry::JobAdmissionReservation;
use knovum_local_resources::preparation::PreparationAdmissionReservation;

pub(super) struct MaintenanceAdmission {
    _spaces: [JobAdmissionReservation; 4],
    _extensions: JobAdmissionReservation,
    _preparation: PreparationAdmissionReservation,
}

pub(super) async fn reserve<R: Runtime>(
    app: &AppHandle<R>,
) -> Result<MaintenanceAdmission, String> {
    let admission = MaintenanceAdmission {
        _spaces: crate::spaces::backup::reserve_maintenance()?,
        _extensions: knovum_extensions::reserve_plugin_operations_for_maintenance()?,
        _preparation: knovum_local_resources::preparation::reserve_maintenance()?,
    };
    crate::spaces::backup::prepare_package_staging(app).await?;
    let pool = crate::sqlite::connect_feature_database(app, "spaces.db").await?;
    let mut connection = pool.acquire().await.map_err(|error| error.to_string())?;
    crate::spaces::backup::assert_quiescent(&mut connection).await?;
    Ok(admission)
}
