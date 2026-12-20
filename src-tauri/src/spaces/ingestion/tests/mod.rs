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
