use super::{processing_error, ASSET_PROCESSING_CANCELLED};

#[test]
fn asset_processing_cancellation_has_an_explicit_product_code() {
    let error = processing_error(ASSET_PROCESSING_CANCELLED.to_owned());
    assert_eq!(
        error.code,
        crate::foundation::app_error::AppErrorCode::SpaceAssetProcessingCancelled
    );
    assert_eq!(
        processing_error("enrichment-error: vendor detail".into()).code,
        crate::foundation::app_error::AppErrorCode::OperationFailed
    );
}
