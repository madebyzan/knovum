#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

use std::path::Path;

use crate::pdf_input::{PdfInput, PdfRegion};

pub struct PdfRaster {
    pub bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// An opened PDF document that rasterizes pages and regions without re-opening or re-parsing the
/// source on every occurrence.
pub struct PdfRenderer {
    #[cfg(target_os = "linux")]
    inner: linux::Renderer,
    #[cfg(target_os = "macos")]
    inner: macos::Renderer,
    #[cfg(target_os = "windows")]
    inner: windows::Renderer,
}

#[derive(Clone, Copy, Debug)]
pub(super) struct PdfRenderLimits {
    pub(super) max_long_edge_px: f64,
    pub(super) max_scale: f64,
}

impl PdfRenderLimits {
    /// Balanced budget for multi-page OCR and embedded visual extraction.
    const EXTRACTION: Self = Self {
        max_long_edge_px: 2048.0,
        max_scale: 2.0,
    };

    /// HiDPI budget for single-page PDF canvas cover thumbnails on Retina displays.
    const COVER: Self = Self {
        max_long_edge_px: 3072.0,
        max_scale: 4.0,
    };
}

impl PdfRenderer {
    pub fn open(source: &Path) -> Result<Self, String> {
        #[cfg(target_os = "macos")]
        {
            Ok(Self {
                inner: macos::Renderer::open(source)?,
            })
        }
        #[cfg(target_os = "linux")]
        {
            Ok(Self {
                inner: linux::Renderer::open(source)?,
            })
        }
        #[cfg(target_os = "windows")]
        {
            Ok(Self {
                inner: windows::Renderer::open(source)
                    .map_err(|error| format!("Windows PDF rendering failed: {error}"))?,
            })
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        {
            let _ = source;
            Err("Native PDF processing is not supported on this platform".into())
        }
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > 128 * 1024 * 1024 {
            return Err("PDF snapshot byte budget is invalid".into());
        }
        #[cfg(target_os = "macos")]
        {
            Ok(Self {
                inner: macos::Renderer::from_bytes(bytes)?,
            })
        }
        #[cfg(target_os = "linux")]
        {
            Ok(Self {
                inner: linux::Renderer::from_bytes(bytes)?,
            })
        }
        #[cfg(target_os = "windows")]
        {
            Ok(Self {
                inner: windows::Renderer::from_bytes(bytes)
                    .map_err(|error| format!("Windows PDF rendering failed: {error}"))?,
            })
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        {
            Err("Native PDF processing is not supported on this platform".into())
        }
    }

    pub fn render(&self, input: &PdfInput) -> Result<PdfRaster, String> {
        self.render_region(input.page(), input.region(), PdfRenderLimits::EXTRACTION)
    }

    pub fn render_cover_page(&self, page: u32) -> Result<PdfRaster, String> {
        self.render_region(page, None, PdfRenderLimits::COVER)
    }

    fn render_region(
        &self,
        page: u32,
        region: Option<PdfRegion>,
        limits: PdfRenderLimits,
    ) -> Result<PdfRaster, String> {
        if page == 0 {
            return Err("PDF page numbers start at one".into());
        }
        #[cfg(target_os = "macos")]
        {
            self.inner.render(page, region, limits)
        }
        #[cfg(target_os = "linux")]
        {
            self.inner.render(page, region, limits)
        }
        #[cfg(target_os = "windows")]
        {
            self.inner
                .render(page, region, limits)
                .map_err(|error| format!("Windows PDF rendering failed: {error}"))
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        {
            let _ = (region, limits);
            Err("Native PDF processing is not supported on this platform".into())
        }
    }
}

fn viewport(width: f64, height: f64, region: Option<PdfRegion>) -> Result<PdfRegion, String> {
    let page = PdfRegion {
        x: 0.0,
        y: 0.0,
        width,
        height,
    };
    page.validate()?;
    let Some(region) = region else {
        return Ok(page);
    };
    region.validate()?;
    let x = region.x.max(0.0);
    let y = region.y.max(0.0);
    let clipped = PdfRegion {
        x,
        y,
        width: (region.x + region.width).min(width) - x,
        height: (region.y + region.height).min(height) - y,
    };
    clipped
        .validate()
        .map_err(|_| "PDF image region is outside the visible page".to_string())?;
    Ok(clipped)
}

fn dimensions(width: f64, height: f64, limits: PdfRenderLimits) -> Result<(u32, u32), String> {
    if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
        return Err("PDF page dimensions are invalid".into());
    }
    let scale = (limits.max_long_edge_px / width.max(height)).min(limits.max_scale);
    Ok((
        (width * scale).ceil().max(1.0) as u32,
        (height * scale).ceil().max(1.0) as u32,
    ))
}

#[cfg(test)]
mod tests;
