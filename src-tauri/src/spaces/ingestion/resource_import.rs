use std::{
    fs::{self, File},
    io::Read,
    path::Path,
};

use serde_json::{json, Value};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use super::{
    contracts::{sanitize_tags, PreparedCapture, MAX_CODE_PREVIEW_BYTES},
    media_payload::{
        build_capture_payload, infer_file_extension, persist_asset_bytes, pick_title,
        sanitize_file_name, truncate_utf8, MAX_STREAMED_CAPTURE_BYTES,
    },
};
use crate::{
    foundation::app_error::AppError,
    spaces::assets::{
        asset_directory,
        import::{copy::copy_resource, markdown::is_markdown},
    },
    web_capture::capture_remote_resource,
};
use knovum_media::file_inspection::{
    archive_entries, classify_file, entry_search_text, read_text_preview, ResourceClassification,
};

const HEAD_SNIFF_BYTES: usize = 8192;
const MAX_INLINE_MARKDOWN_BYTES: u64 = 4 * 1024 * 1024;
const MAX_REMOTE_RESOURCE_BYTES: usize = 50 * 1024 * 1024;

pub(crate) enum ResourceImportSource {
    LocalPath(String),
    RemoteUrl(String),
}

impl ResourceImportSource {
    pub(crate) fn parse(file_path: Option<String>, url: Option<String>) -> Result<Self, AppError> {
        let local = file_path
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty());
        let remote = url
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty());
        match (local, remote) {
            (Some(_), Some(_)) => Err(AppError::invalid(
                "import-resource accepts either filePath or url, not both",
            )),
            (Some(path), None) => Ok(Self::LocalPath(path)),
            (None, Some(remote_url)) => Ok(Self::RemoteUrl(remote_url)),
            (None, None) => Err(AppError::invalid(
                "import-resource requires filePath or url",
            )),
        }
    }
}

pub(crate) async fn prepare_resource_import(
    app: &AppHandle,
    source: ResourceImportSource,
    title_override: Option<&str>,
    file_name: Option<String>,
    tags: &[String],
) -> Result<PreparedCapture, AppError> {
    let clean_tags = sanitize_tags(tags)?;
    let mut prepared = match source {
        ResourceImportSource::LocalPath(file_path) => {
            let app_handle = app.clone();
            let title_owned = title_override.map(str::to_owned);
            crate::foundation::blocking::run(move || {
                let dir = asset_directory(&app_handle)?;
                prepare_local_file_into_dir(
                    &dir,
                    &file_path,
                    title_owned.as_deref(),
                    file_name.as_deref(),
                )
            })
            .await?
        }
        ResourceImportSource::RemoteUrl(remote_url) => {
            prepare_remote_url_resource(app, remote_url, title_override, file_name).await?
        }
    };
    if !clean_tags.is_empty() {
        prepared.data["tags"] = json!(clean_tags);
    }
    Ok(prepared)
}

pub(super) fn prepare_local_file_into_dir(
    asset_dir: &Path,
    raw_path: &str,
    title_override: Option<&str>,
    file_name: Option<&str>,
) -> Result<PreparedCapture, AppError> {
    let source = Path::new(raw_path.trim());
    if !source.is_absolute() {
        return Err(AppError::invalid(
            "import-resource filePath must be an absolute path",
        ));
    }
    let metadata = fs::symlink_metadata(source).map_err(|error| {
        AppError::invalid(format!("import-resource source is not readable: {error}"))
    })?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::invalid(
            "A symbolic link cannot be imported as a Space resource",
        ));
    }
    if !metadata.is_file() {
        return Err(AppError::invalid(
            "Only regular files can be imported into the Space",
        ));
    }
    if metadata.len() == 0 {
        return Err(AppError::invalid("import-resource source file is empty"));
    }
    if metadata.len() > MAX_STREAMED_CAPTURE_BYTES {
        return Err(AppError::invalid(
            "import-resource source exceeds the 4 GiB asset limit",
        ));
    }

    let source_name = source
        .file_name()
        .and_then(|value| value.to_str())
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let effective_name = file_name.or(source_name);

    if is_markdown(source) && metadata.len() <= MAX_INLINE_MARKDOWN_BYTES {
        if let Ok(text) = fs::read_to_string(source) {
            return Ok(build_inline_markdown_capture(
                title_override,
                effective_name,
                text,
            ));
        }
    }

    let head = read_head_bytes(source)?;
    let ext = infer_file_extension(&head, "", effective_name);
    validate_svg_if_claimed(&ext, effective_name, &head)?;

    let target = asset_dir.join(format!("capture-{}.{ext}", Uuid::new_v4()));
    let copied = copy_resource(source, &target, &CancellationToken::new(), |_| Ok(()))
        .map_err(AppError::invalid)?;
    finalize_written_asset(
        &target,
        copied.size_bytes,
        copied.revision,
        title_override,
        effective_name,
        &ext,
        "",
    )
}

async fn prepare_remote_url_resource(
    app: &AppHandle,
    remote_url: String,
    title_override: Option<&str>,
    file_name: Option<String>,
) -> Result<PreparedCapture, AppError> {
    let fetched = capture_remote_resource(&remote_url, MAX_REMOTE_RESOURCE_BYTES)
        .await
        .map_err(AppError::invalid)?;
    let mime = fetched
        .content_type
        .as_deref()
        .unwrap_or("")
        .to_ascii_lowercase();
    let head = &fetched.bytes[..fetched.bytes.len().min(HEAD_SNIFF_BYTES)];
    let sniffed_html = infer::get(head).is_some_and(|kind| kind.mime_type() == "text/html");
    if mime == "text/html" || mime == "application/xhtml+xml" || sniffed_html {
        return Err(AppError::invalid(
            "import-resource url returned an HTML webpage; use capture-webpage for webpages",
        ));
    }

    let url_file_name = fetched
        .final_url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let effective_name = file_name.as_deref().or(url_file_name);
    let ext = infer_file_extension(head, &mime, effective_name);
    validate_svg_if_claimed(&ext, effective_name, head)?;
    if (ext == "md" || ext == "markdown" || mime == "text/markdown")
        && fetched.bytes.len() as u64 <= MAX_INLINE_MARKDOWN_BYTES
    {
        if let Ok(text) = String::from_utf8(fetched.bytes.clone()) {
            return Ok(build_inline_markdown_capture(
                title_override,
                effective_name,
                text,
            ));
        }
    }

    let (asset_path, source_revision, size) =
        persist_asset_bytes(app.clone(), fetched.bytes, ext.clone()).await?;
    let title_owned = title_override.map(str::to_owned);
    let effective_owned = effective_name.map(str::to_owned);
    crate::foundation::blocking::run(move || {
        finalize_written_asset(
            Path::new(&asset_path),
            size as u64,
            source_revision,
            title_owned.as_deref(),
            effective_owned.as_deref(),
            &ext,
            &mime,
        )
    })
    .await
}

fn finalize_written_asset(
    target: &Path,
    size_bytes: u64,
    source_revision: String,
    title_override: Option<&str>,
    effective_name: Option<&str>,
    ext: &str,
    mime: &str,
) -> Result<PreparedCapture, AppError> {
    let built = build_capture_payload(
        target,
        size_bytes,
        source_revision,
        title_override,
        effective_name,
        ext,
        mime,
    )
    .map(|mut capture| {
        enrich_file_preview(target, effective_name, &mut capture);
        capture
    });
    match built {
        Ok(capture) => Ok(capture),
        Err(reason) => {
            let _ = fs::remove_file(target);
            Err(AppError::invalid(reason))
        }
    }
}

fn build_inline_markdown_capture(
    title_override: Option<&str>,
    effective_name: Option<&str>,
    text: String,
) -> PreparedCapture {
    let fallback_stem = effective_name
        .and_then(|name| Path::new(name).file_stem().and_then(|s| s.to_str()))
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let title = pick_title(title_override, fallback_stem, "Imported Markdown");
    PreparedCapture {
        kind: "markdown",
        title: title.clone(),
        width: 260.0,
        height: 184.0,
        data: json!({
            "kind": "markdown",
            "title": title,
            "text": text,
        }),
        created_asset_path: None,
    }
}

fn enrich_file_preview(target: &Path, effective_name: Option<&str>, capture: &mut PreparedCapture) {
    if capture.kind != "file" {
        return;
    }
    let display_name = sanitize_file_name(effective_name, "capture");
    let classification = match classify_file(Path::new(&display_name)) {
        ResourceClassification::File => classify_file(target),
        other => other,
    };
    if classification == ResourceClassification::Archive {
        if let Ok(entries) = archive_entries(target, &display_name) {
            let preview = entry_search_text(&entries);
            capture.data["previewText"] =
                Value::String(truncate_utf8(&preview, MAX_CODE_PREVIEW_BYTES));
            if let Ok(entries_json) = serde_json::to_value(entries) {
                capture.data["entries"] = entries_json;
            }
        }
        return;
    }
    if classification.is_text_document() {
        if let Ok(preview) = read_text_preview(target) {
            capture.data["previewText"] =
                Value::String(truncate_utf8(&preview, MAX_CODE_PREVIEW_BYTES));
        }
    }
}

fn read_head_bytes(source: &Path) -> Result<Vec<u8>, AppError> {
    let mut file = File::open(source).map_err(|error| {
        AppError::invalid(format!("Failed to open import-resource source: {error}"))
    })?;
    let mut buf = vec![0_u8; HEAD_SNIFF_BYTES];
    let read = file.read(&mut buf).map_err(|error| {
        AppError::invalid(format!("Failed to read import-resource source: {error}"))
    })?;
    buf.truncate(read);
    Ok(buf)
}

fn validate_svg_if_claimed(
    ext: &str,
    effective_name: Option<&str>,
    head: &[u8],
) -> Result<(), AppError> {
    let claims_svg = ext.eq_ignore_ascii_case("svg")
        || effective_name.is_some_and(|name| {
            Path::new(name)
                .extension()
                .and_then(|value| value.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("svg"))
        });
    if claims_svg && !looks_like_svg(head) {
        return Err(AppError::invalid(
            "import-resource SVG source does not contain a valid SVG document",
        ));
    }
    Ok(())
}

fn looks_like_svg(bytes: &[u8]) -> bool {
    let Ok(text) = std::str::from_utf8(bytes) else {
        return false;
    };
    let lower = text
        .trim_start_matches('\u{feff}')
        .trim_start()
        .chars()
        .take(512)
        .collect::<String>()
        .to_ascii_lowercase();
    lower.starts_with("<svg") || (lower.starts_with("<?xml") && lower.contains("<svg"))
}
