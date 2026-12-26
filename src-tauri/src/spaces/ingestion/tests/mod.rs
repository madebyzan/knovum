mod voice_capture;

use super::url_normalize::normalize_url;

#[test]
fn url_normalization_strips_tracking_params_fragments_and_default_ports() {
    assert_eq!(
        normalize_url("https://Example.COM:443/docs/rag/?utm_source=x&b=2&a=1&fbclid=99#section")
            .unwrap(),
        "https://example.com/docs/rag?a=1&b=2"
    );
    assert_eq!(
        normalize_url("http://example.com:80/post/").unwrap(),
        "http://example.com/post"
    );
    assert_eq!(
        normalize_url("https://example.com/").unwrap(),
        "https://example.com/"
    );
}

#[test]
fn url_normalization_rejects_non_http_and_embedded_credentials() {
    assert!(normalize_url("javascript:alert(1)").is_err());
    assert!(normalize_url("file:///etc/passwd").is_err());
    assert!(normalize_url("https://user:pass@example.com/path").is_err());
    assert!(normalize_url("   ").is_err());
}

#[tokio::test]
async fn streaming_binary_capture_writes_to_disk_cleans_up_overflow_and_classifies_media_kinds() {
    use crate::foundation::local_http::stream_body_to_temp_file;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };

    let temp_dir =
        std::env::temp_dir().join(format!("knovum-stream-test-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();

    // 1. Overflow rejects with 413 and leaves zero partial files behind.
    let overflow_req = Request::builder()
        .method("POST")
        .uri("/api/v1/captures")
        .body(Body::from(vec![b'x'; 64]))
        .unwrap();
    let overflow_err = stream_body_to_temp_file(overflow_req, &temp_dir, 32)
        .await
        .err()
        .unwrap();
    assert_eq!(overflow_err, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(std::fs::read_dir(&temp_dir).unwrap().count(), 0);

    // 2. Empty body rejects with 400 and leaves zero files behind.
    let empty_req = Request::builder()
        .method("POST")
        .uri("/api/v1/captures")
        .body(Body::empty())
        .unwrap();
    let empty_err = stream_body_to_temp_file(empty_req, &temp_dir, 1024)
        .await
        .err()
        .unwrap();
    assert_eq!(empty_err, StatusCode::BAD_REQUEST);
    assert_eq!(std::fs::read_dir(&temp_dir).unwrap().count(), 0);

    // 3. Valid PNG streams to disk, reads header-only dimensions, and classifies as `image`.
    let mut png_bytes = Vec::new();
    let img = image::RgbaImage::from_pixel(3, 5, image::Rgba([10, 20, 30, 255]));
    img.write_to(
        &mut std::io::Cursor::new(&mut png_bytes),
        image::ImageFormat::Png,
    )
    .unwrap();
    let png_req = Request::builder()
        .method("POST")
        .uri("/api/v1/captures")
        .body(Body::from(png_bytes.clone()))
        .unwrap();
    let streamed_png = stream_body_to_temp_file(png_req, &temp_dir, 1024 * 1024)
        .await
        .unwrap();
    assert_eq!(streamed_png.size_bytes, png_bytes.len() as u64);
    let prepared_img = super::media_payload::finalize_streamed_capture(
        streamed_png,
        Some("Sample PNG"),
        &["shot".into()],
        "image/png",
        Some("shot.png".into()),
    )
    .await
    .unwrap();
    assert_eq!(prepared_img.kind, "image");
    assert_eq!(prepared_img.data["intrinsicWidth"], 3);
    assert_eq!(prepared_img.data["intrinsicHeight"], 5);
    assert_eq!(prepared_img.data["tags"], serde_json::json!(["shot"]));

    // 4. Video, audio, and PDF classify into native Knovum node kinds via file_inspection.
    for (name, mime, expected_kind) in [
        ("meeting.mp4", "video/mp4", "video"),
        ("podcast.mp3", "audio/mpeg", "audio"),
        ("paper.pdf", "application/pdf", "file"),
        ("script.rs", "text/plain", "code"),
    ] {
        let req = Request::builder()
            .method("POST")
            .uri("/api/v1/captures")
            .body(Body::from(b"fn main() {}".to_vec()))
            .unwrap();
        let streamed = stream_body_to_temp_file(req, &temp_dir, 1024 * 1024)
            .await
            .unwrap();
        let prepared = super::media_payload::finalize_streamed_capture(
            streamed,
            None,
            &[],
            mime,
            Some(name.into()),
        )
        .await
        .unwrap();
        assert_eq!(prepared.kind, expected_kind, "classification for {name}");
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[test]
fn resource_import_handles_all_supported_kinds_and_security_boundaries() {
    use super::resource_import::{prepare_local_file_into_dir, ResourceImportSource};

    // 0. Source parsing enforces strict mutual exclusivity between filePath and url.
    assert!(ResourceImportSource::parse(None, None).is_err());
    assert!(
        ResourceImportSource::parse(Some("/tmp/a.png".into()), Some("https://x/a.png".into()))
            .is_err()
    );
    assert!(matches!(
        ResourceImportSource::parse(Some(" /tmp/a.png ".into()), None).unwrap(),
        ResourceImportSource::LocalPath(_)
    ));
    assert!(matches!(
        ResourceImportSource::parse(None, Some(" https://x/a.png ".into())).unwrap(),
        ResourceImportSource::RemoteUrl(_)
    ));

    let temp_dir =
        std::env::temp_dir().join(format!("knovum-local-file-test-{}", uuid::Uuid::new_v4()));
    let asset_dir = temp_dir.join("assets");
    std::fs::create_dir_all(&asset_dir).unwrap();

    // 1. Image (PNG) -> managed asset copy with dimensions & sha256 revision.
    let png_path = temp_dir.join("chart_300dpi.png");
    let img = image::RgbaImage::from_pixel(16, 9, image::Rgba([37, 99, 235, 255]));
    img.save(&png_path).unwrap();
    let captured_png = prepare_local_file_into_dir(
        &asset_dir,
        png_path.to_str().unwrap(),
        Some("300 DPI Chart"),
        None,
    )
    .unwrap();
    assert_eq!(captured_png.kind, "image");
    assert_eq!(captured_png.title, "300 DPI Chart");
    assert_eq!(captured_png.data["fileName"], "chart_300dpi.png");
    assert_eq!(captured_png.data["intrinsicWidth"], 16);
    assert_eq!(captured_png.data["intrinsicHeight"], 9);
    assert!(captured_png.data["sourceRevision"]
        .as_str()
        .unwrap()
        .starts_with("sha256:"));
    let managed = std::path::PathBuf::from(captured_png.created_asset_path.unwrap());
    assert!(managed.exists() && managed.starts_with(&asset_dir));

    // 2. Vector SVG -> image node.
    let svg_path = temp_dir.join("diagram.svg");
    std::fs::write(
        &svg_path,
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>"#,
    )
    .unwrap();
    let svg =
        prepare_local_file_into_dir(&asset_dir, svg_path.to_str().unwrap(), None, None).unwrap();
    assert_eq!(svg.kind, "image");
    assert_eq!(svg.data["fileName"], "diagram.svg");

    // 3. Video, Audio, PDF, and Code -> native Knovum kinds through canonical classifier.
    for (filename, content, expected_kind) in [
        ("demo.mp4", b"fake-mp4-stream".as_slice(), "video"),
        ("briefing.mp3", b"fake-mp3-stream".as_slice(), "audio"),
        (
            "ic_memo.pdf",
            b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n".as_slice(),
            "file",
        ),
        (
            "simulator.py",
            b"def run():\n    return 42\n".as_slice(),
            "code",
        ),
    ] {
        let path = temp_dir.join(filename);
        std::fs::write(&path, content).unwrap();
        let captured =
            prepare_local_file_into_dir(&asset_dir, path.to_str().unwrap(), None, None).unwrap();
        assert_eq!(captured.kind, expected_kind, "kind mismatch for {filename}");
        assert!(captured.created_asset_path.is_some());
    }

    // 4. Markdown file -> native editable markdown node (no duplicate binary asset file).
    let md_path = temp_dir.join("memo.md");
    std::fs::write(&md_path, "# Thesis\n\nBody text.").unwrap();
    let md =
        prepare_local_file_into_dir(&asset_dir, md_path.to_str().unwrap(), None, None).unwrap();
    assert_eq!(md.kind, "markdown");
    assert_eq!(md.title, "memo");
    assert!(md.created_asset_path.is_none());

    // 5. Security boundaries: rejects relative path, directory, empty file, spoofed PNG, spoofed SVG, and symlinks.
    assert!(prepare_local_file_into_dir(&asset_dir, "relative.png", None, None).is_err());
    assert!(
        prepare_local_file_into_dir(&asset_dir, temp_dir.to_str().unwrap(), None, None).is_err()
    );

    let empty_path = temp_dir.join("empty.pdf");
    std::fs::write(&empty_path, b"").unwrap();
    assert!(
        prepare_local_file_into_dir(&asset_dir, empty_path.to_str().unwrap(), None, None).is_err()
    );

    let spoofed_png = temp_dir.join("secret.png");
    std::fs::write(&spoofed_png, b"not a real png secret=123").unwrap();
    assert!(
        prepare_local_file_into_dir(&asset_dir, spoofed_png.to_str().unwrap(), None, None).is_err()
    );

    let spoofed_svg = temp_dir.join("fake.svg");
    std::fs::write(&spoofed_svg, b"<html><script>alert(1)</script></html>").unwrap();
    assert!(
        prepare_local_file_into_dir(&asset_dir, spoofed_svg.to_str().unwrap(), None, None).is_err()
    );

    #[cfg(unix)]
    {
        let link_path = temp_dir.join("symlink.png");
        std::os::unix::fs::symlink(&png_path, &link_path).unwrap();
        assert!(
            prepare_local_file_into_dir(&asset_dir, link_path.to_str().unwrap(), None, None)
                .is_err()
        );
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}
