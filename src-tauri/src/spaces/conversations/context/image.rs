use crate::spaces::conversations::upload;

pub(super) struct ImageAttachmentContent {
    pub bytes: Vec<u8>,
    pub media_type: &'static str,
}

pub(super) async fn thumbnail(path: std::path::PathBuf) -> Result<String, String> {
    crate::foundation::blocking::run(move || {
        use base64::Engine;
        let (width, height) = image::image_dimensions(&path).map_err(|error| error.to_string())?;
        if u64::from(width) * u64::from(height) > 24_000_000 {
            return Err("conversation-attachment-too-large: image exceeds 24 megapixels".into());
        }
        let image = image::open(path)
            .map_err(|error| error.to_string())?
            .thumbnail(144, 144);
        let mut bytes = std::io::Cursor::new(Vec::new());
        image
            .write_to(&mut bytes, image::ImageFormat::Png)
            .map_err(|error| error.to_string())?;
        Ok(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes.into_inner())
        ))
    })
    .await
}

pub(in crate::spaces::conversations) async fn image_input_from_file(
    path: &std::path::Path,
    allow_public_upload: bool,
) -> Result<crate::agent_runtime::protocol::messages::AgentContentPart, String> {
    let image = read_image_attachment(path).await?;
    image_part(image.bytes, image.media_type, allow_public_upload).await
}

const MAX_INLINE_IMAGE_BYTES: usize = 10 * 1024 * 1024;

/// Conversation images follow one delivery rule: remote models receive a staged
/// URL when object storage is available; local loopback models (or offline runs
/// without object storage) receive pixels inline and never upload externally.
/// If public staging fails (e.g. unverified email 403, rate limit, unsupported
/// MIME), fall back cleanly to inline base64 when within inline size limits.
pub(in crate::spaces::conversations) async fn image_part(
    bytes: Vec<u8>,
    media_type: &str,
    allow_public_upload: bool,
) -> Result<crate::agent_runtime::protocol::messages::AgentContentPart, String> {
    use crate::agent_runtime::protocol::messages::AgentContentPart;
    if allow_public_upload && crate::object_storage::available().await {
        if bytes.len() <= MAX_INLINE_IMAGE_BYTES {
            match crate::object_storage::upload_media(bytes.clone(), media_type).await {
                Ok(url) => {
                    return Ok(AgentContentPart::ImageLink {
                        mime_type: media_type.into(),
                        url,
                    });
                }
                Err(error) => {
                    log::warn!(
                        "Conversation image public staging failed ({error}); falling back to inline base64"
                    );
                }
            }
        } else {
            let url = crate::object_storage::upload_media(bytes, media_type)
                .await
                .map_err(|error| error.to_string())?;
            return Ok(AgentContentPart::ImageLink {
                mime_type: media_type.into(),
                url,
            });
        }
    }
    use base64::Engine;
    Ok(AgentContentPart::Image {
        mime_type: media_type.into(),
        data: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

pub(super) async fn read_image_attachment(
    path: &std::path::Path,
) -> Result<ImageAttachmentContent, String> {
    let media_type = mime_guess::from_path(path)
        .first_raw()
        .ok_or("builtin-agent-image-invalid: image media type is unavailable")?;
    let source = path.to_path_buf();
    let bytes = crate::foundation::blocking::run(move || upload::read_image(&source, media_type))
        .await
        .map_err(|error| error.to_string())?;
    Ok(ImageAttachmentContent { bytes, media_type })
}
