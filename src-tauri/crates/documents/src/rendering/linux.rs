use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use image::imageops::FilterType;
use image::{GenericImageView, ImageFormat};

use crate::pdf_input::PdfRegion;

use super::{dimensions, viewport, PdfRaster, PdfRenderLimits};

pub(super) struct Renderer {
    source: PathBuf,
    temporary_source: Option<PathBuf>,
}

impl Renderer {
    pub(super) fn open(source: &Path) -> Result<Self, String> {
        if !source.is_file() {
            return Err(format!("PDF source does not exist: {}", source.display()));
        }
        Ok(Self {
            source: source.to_path_buf(),
            temporary_source: None,
        })
    }

    pub(super) fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        let path = std::env::temp_dir().join(format!("knovum-pdf-{}.pdf", uuid::Uuid::new_v4()));
        fs::write(&path, bytes)
            .map_err(|error| format!("failed to write temporary PDF: {error}"))?;
        Ok(Self {
            source: path.clone(),
            temporary_source: Some(path),
        })
    }

    pub(super) fn render(
        &self,
        page: u32,
        region: Option<PdfRegion>,
        limits: PdfRenderLimits,
    ) -> Result<PdfRaster, String> {
        let (page_width, page_height) = page_size(&self.source, page)?;
        let viewport = viewport(page_width, page_height, region)?;
        let (target_width, target_height) = dimensions(viewport.width, viewport.height, limits)?;
        let scale = target_width as f64 / viewport.width;
        let dpi = (72.0 * scale).ceil().max(1.0);
        let temporary_dir = RenderDirectory::new();
        fs::create_dir_all(&temporary_dir.path)
            .map_err(|error| format!("failed to create PDF render directory: {error}"))?;
        let prefix = temporary_dir.path.join("page");
        let output = Command::new("pdftoppm")
            .args([
                "-f",
                &page.to_string(),
                "-l",
                &page.to_string(),
                "-singlefile",
                "-png",
            ])
            .arg("-r")
            .arg(format!("{dpi:.2}"))
            .arg(&self.source)
            .arg(&prefix)
            .output()
            .map_err(|error| {
                format!("Linux PDF rendering requires poppler-utils (pdftoppm): {error}")
            })?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("pdftoppm failed: {}", stderr.trim()));
        }
        let rendered = prefix.with_extension("png");
        let image = image::open(&rendered)
            .map_err(|error| format!("failed to open PDF raster: {error}"))?;
        let (image_width, image_height) = image.dimensions();
        let x = ((viewport.x * scale).round() as u32).min(image_width.saturating_sub(1));
        let y_from_bottom =
            ((viewport.y * scale).round() as u32).min(image_height.saturating_sub(1));
        let crop_height = (target_height.min(image_height.saturating_sub(y_from_bottom))).max(1);
        let crop_width = target_width.min(image_width.saturating_sub(x)).max(1);
        let y = image_height.saturating_sub(y_from_bottom.saturating_add(crop_height));
        let cropped = image.crop_imm(x, y, crop_width, crop_height);
        let resized = if cropped.width() != target_width || cropped.height() != target_height {
            cropped.resize_exact(target_width, target_height, FilterType::Lanczos3)
        } else {
            cropped
        };
        let mut bytes = Vec::new();
        resized
            .write_to(&mut std::io::Cursor::new(&mut bytes), ImageFormat::Png)
            .map_err(|error| format!("failed to encode PDF raster: {error}"))?;
        Ok(PdfRaster {
            bytes,
            width: target_width,
            height: target_height,
        })
    }
}

impl Drop for Renderer {
    fn drop(&mut self) {
        if let Some(path) = &self.temporary_source {
            let _ = fs::remove_file(path);
        }
    }
}

fn page_size(source: &Path, page: u32) -> Result<(f64, f64), String> {
    let output = Command::new("pdfinfo")
        .args(["-f", &page.to_string(), "-l", &page.to_string()])
        .arg(source)
        .output()
        .map_err(|error| {
            format!("Linux PDF rendering requires poppler-utils (pdfinfo): {error}")
        })?;
    if !output.status.success() {
        return Err(format!(
            "pdfinfo failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        if let Some((_, size)) = line.split_once("size:") {
            let values = size
                .split_whitespace()
                .filter_map(|value| value.parse::<f64>().ok())
                .take(2)
                .collect::<Vec<_>>();
            if values.len() == 2 {
                let width = values[0];
                let height = values[1];
                return Ok((width, height));
            }
        }
    }
    Err("pdfinfo did not report a page size".into())
}

fn tempfile_dir() -> PathBuf {
    std::env::temp_dir().join(format!("knovum-pdf-render-{}", uuid::Uuid::new_v4()))
}

struct RenderDirectory {
    path: PathBuf,
}

impl RenderDirectory {
    fn new() -> Self {
        Self {
            path: tempfile_dir(),
        }
    }
}

impl Drop for RenderDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}
