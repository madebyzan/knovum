use super::{media_acquisition_error, media_preparation_error};

#[test]
fn media_cancellation_has_an_explicit_command_code() {
    let acquisition = media_acquisition_error(
        knovum_media::media::acquisition::yt_dlp::ACQUISITION_CANCELLED.to_owned(),
    );
    let preparation = media_preparation_error(
        knovum_local_resources::model_preparation::RESOURCE_PREPARATION_CANCELLED.to_owned(),
    );
    assert_eq!(
        acquisition.code,
        crate::foundation::app_error::AppErrorCode::MediaAcquisitionCancelled
    );
    assert_eq!(
        preparation.code,
        crate::foundation::app_error::AppErrorCode::MediaAcquisitionCancelled
    );
    assert!(preparation.message.contains("Media import was cancelled"));
}
