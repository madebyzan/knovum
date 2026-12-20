use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
};

use axum::{
    body::Body,
    http::{header, Request, StatusCode},
};
use futures::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncWriteExt, BufWriter};

const HEAD_SNIFF_BYTES: usize = 8 * 1024;
const COPY_BUFFER_BYTES: usize = 64 * 1024;

/// RAII wrapper around a streamed temporary file on disk. Automatically removes the temporary
/// file on drop (including early error returns or future cancellation) unless disarmed via
/// `persist_to`.
pub struct StreamedBodyFile {
    temp_path: Option<PathBuf>,
    pub sha256: String,
    pub size_bytes: u64,
    pub head_bytes: Vec<u8>,
}

impl StreamedBodyFile {
    pub fn path(&self) -> &Path {
        self.temp_path
            .as_deref()
            .expect("StreamedBodyFile path accessed after persist")
    }

    /// Atomically renames the temporary file to `target`, disarming the Drop cleanup on success.
    pub fn persist_to(mut self, target: &Path) -> std::io::Result<()> {
        let Some(temp) = self.temp_path.as_ref() else {
            return Err(std::io::Error::new(
                std::io::ErrorKind::NotFound,
                "temporary stream file already consumed",
            ));
        };
        std::fs::rename(temp, target)?;
        self.temp_path = None;
        Ok(())
    }

    pub fn from_bytes(target_dir: &Path, bytes: &[u8]) -> std::io::Result<Self> {
        std::fs::create_dir_all(target_dir)?;
        let temp_path = target_dir.join(format!("stream-{}.part", uuid::Uuid::new_v4()));
        let mut guard = TempPathGuard(Some(temp_path.clone()));
        std::fs::write(&temp_path, bytes)?;
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let head_len = bytes.len().min(HEAD_SNIFF_BYTES);
        Ok(Self {
            temp_path: guard.0.take(),
            sha256: hex::encode(hasher.finalize()),
            size_bytes: bytes.len() as u64,
            head_bytes: bytes[..head_len].to_vec(),
        })
    }

    pub fn from_local_file(
        target_dir: &Path,
        source: &Path,
        max_bytes: u64,
    ) -> std::io::Result<Self> {
        let mut reader = open_regular_nofollow(source)?;
        let meta = reader.metadata()?;
        if !meta.is_file() {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "Path is not a regular file",
            ));
        }
        if meta.len() > max_bytes {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "File exceeds maximum allowed capture size",
            ));
        }
        std::fs::create_dir_all(target_dir)?;
        let temp_path = target_dir.join(format!("stream-{}.part", uuid::Uuid::new_v4()));
        let mut guard = TempPathGuard(Some(temp_path.clone()));
        let mut writer = std::fs::File::create(&temp_path)?;
        let mut hasher = Sha256::new();
        let mut head_bytes = Vec::with_capacity(HEAD_SNIFF_BYTES.min(meta.len() as usize));
        let mut total = 0_u64;
        let mut buf = [0_u8; COPY_BUFFER_BYTES];
        loop {
            let read = reader.read(&mut buf)?;
            if read == 0 {
                break;
            }
            total = total.saturating_add(read as u64);
            if total > max_bytes {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "File exceeds maximum allowed capture size",
                ));
            }
            writer.write_all(&buf[..read])?;
            hasher.update(&buf[..read]);
            if head_bytes.len() < HEAD_SNIFF_BYTES {
                let take = (HEAD_SNIFF_BYTES - head_bytes.len()).min(read);
                head_bytes.extend_from_slice(&buf[..take]);
            }
        }
        writer.flush()?;
        Ok(Self {
            temp_path: guard.0.take(),
            sha256: hex::encode(hasher.finalize()),
            size_bytes: total,
            head_bytes,
        })
    }
}

impl Drop for StreamedBodyFile {
    fn drop(&mut self) {
        if let Some(path) = self.temp_path.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

struct TempPathGuard(Option<PathBuf>);

impl Drop for TempPathGuard {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// Streams an HTTP request body directly to a temporary file inside `target_dir` in O(1) memory,
/// computing an incremental SHA-256 digest and capturing up to 8 KiB of leading bytes for format
/// sniffing. Automatically removes the temporary file on error, disconnect, cancellation, or overflow.
pub async fn stream_body_to_temp_file(
    request: Request<Body>,
    target_dir: &Path,
    max_bytes: u64,
) -> Result<StreamedBodyFile, StatusCode> {
    if let Some(length) = request
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
    {
        if length == 0 {
            return Err(StatusCode::BAD_REQUEST);
        }
        if length > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
    }
    let temp_path = target_dir.join(format!("stream-{}.part", uuid::Uuid::new_v4()));
    let file = tokio::fs::File::create(&temp_path)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut guard = TempPathGuard(Some(temp_path));
    let mut writer = BufWriter::with_capacity(256 * 1024, file);
    let mut hasher = Sha256::new();
    let mut head_bytes = Vec::with_capacity(HEAD_SNIFF_BYTES);
    let mut total: u64 = 0;
    let mut stream = request.into_body().into_data_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|_| StatusCode::BAD_REQUEST)?;
        total = total.saturating_add(bytes.len() as u64);
        if total > max_bytes {
            return Err(StatusCode::PAYLOAD_TOO_LARGE);
        }
        if head_bytes.len() < HEAD_SNIFF_BYTES {
            let take = (HEAD_SNIFF_BYTES - head_bytes.len()).min(bytes.len());
            head_bytes.extend_from_slice(&bytes[..take]);
        }
        hasher.update(&bytes);
        writer
            .write_all(&bytes)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    if total == 0 {
        return Err(StatusCode::BAD_REQUEST);
    }
    writer
        .flush()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    drop(writer);

    Ok(StreamedBodyFile {
        temp_path: guard.0.take(),
        sha256: hex::encode(hasher.finalize()),
        size_bytes: total,
        head_bytes,
    })
}

fn open_regular_nofollow(source: &Path) -> std::io::Result<std::fs::File> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        std::fs::OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW)
            .open(source)
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
        const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        let file = std::fs::OpenOptions::new()
            .read(true)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(source)?;
        if file.metadata()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "Symbolic links and reparse points are not allowed",
            ));
        }
        Ok(file)
    }
    #[cfg(not(any(unix, windows)))]
    {
        if std::fs::symlink_metadata(source)?.file_type().is_symlink() {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "Symbolic links are not allowed",
            ));
        }
        std::fs::File::open(source)
    }
}
