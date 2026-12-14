use objc2_core_foundation::{CFData, CFRetained, CGPoint, CGRect, CGSize, CFURL};
use objc2_core_graphics::{
    CGBitmapContextCreate, CGColorSpace, CGContext, CGDataProvider, CGImageAlphaInfo,
    CGImageByteOrderInfo, CGInterpolationQuality, CGPDFBox, CGPDFDocument, CGPDFPage,
};
use std::{io::Cursor, path::Path};

pub(super) struct Renderer {
    document: CFRetained<CGPDFDocument>,
}

impl Renderer {
    pub(super) fn open(source: &Path) -> Result<Self, String> {
        let url = CFURL::from_file_path(source).ok_or("PDF path cannot be represented as a URL")?;
        let document =
            CGPDFDocument::with_url(Some(&url)).ok_or("Core Graphics could not open PDF")?;
        Self::new(document)
    }

    pub(super) fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        let data = CFData::from_bytes(bytes);
        let provider = CGDataProvider::with_cf_data(Some(&data))
            .ok_or("Core Graphics could not create a PDF data provider")?;
        let document = CGPDFDocument::with_provider(Some(&provider))
            .ok_or("Core Graphics could not open PDF snapshot")?;
        Self::new(document)
    }

    fn new(document: CFRetained<CGPDFDocument>) -> Result<Self, String> {
        if !CGPDFDocument::is_unlocked(Some(&document)) {
            return Err("PDF requires a password".into());
        }
        Ok(Self { document })
    }

    pub(super) fn render(
        &self,
        page: u32,
        region: Option<crate::documents::pdf_input::PdfRegion>,
        limits: super::PdfRenderLimits,
    ) -> Result<super::PdfRaster, String> {
        render_document(&self.document, page, region, limits)
    }
}

fn render_document(
    document: &CGPDFDocument,
    page: u32,
    region: Option<crate::documents::pdf_input::PdfRegion>,
    limits: super::PdfRenderLimits,
) -> Result<super::PdfRaster, String> {
    let page =
        CGPDFDocument::page(Some(document), page as usize).ok_or("PDF page does not exist")?;
    let (bounds, box_kind) = visible_bounds(&page);
    let rotation = CGPDFPage::rotation_angle(Some(&page)).rem_euclid(180);
    let (w, h) = if rotation == 90 {
        (bounds.size.height, bounds.size.width)
    } else {
        (bounds.size.width, bounds.size.height)
    };
    let crop = super::viewport(w, h, region)?;
    let (width, height) = super::dimensions(crop.width, crop.height, limits)?;
    let sx = f64::from(width) / crop.width;
    let sy = f64::from(height) / crop.height;
    let color =
        CGColorSpace::new_device_rgb().ok_or("Core Graphics RGB color space unavailable")?;
    let mut pixels = vec![255_u8; width as usize * height as usize * 4];
    // The owned pixel buffer outlives the context and has the exact checked RGBA stride. Core
    // Graphics draws y-up but stores bitmap rows top-down, so the buffer is already upright.
    let context = unsafe {
        CGBitmapContextCreate(
            pixels.as_mut_ptr().cast(),
            width as usize,
            height as usize,
            8,
            width as usize * 4,
            Some(&color),
            CGImageAlphaInfo::PremultipliedLast.0 | CGImageByteOrderInfo::Order32Big.0,
        )
    }
    .ok_or("Core Graphics bitmap allocation failed")?;
    // The drawing transform never scales up, so it only maps the box onto a page-sized rectangle,
    // applying the page's rotation and box origin; the raster scale is applied explicitly.
    let page_rect = CGRect::new(CGPoint::new(0.0, 0.0), CGSize::new(w, h));
    CGContext::set_interpolation_quality(Some(&context), CGInterpolationQuality::High);
    CGContext::set_should_antialias(Some(&context), true);
    CGContext::set_allows_font_smoothing(Some(&context), true);
    CGContext::set_should_smooth_fonts(Some(&context), true);
    CGContext::scale_ctm(Some(&context), sx, sy);
    CGContext::translate_ctm(Some(&context), -crop.x, -crop.y);
    CGContext::concat_ctm(
        Some(&context),
        CGPDFPage::drawing_transform(Some(&page), box_kind, page_rect, 0, false),
    );
    CGContext::draw_pdf_page(Some(&context), Some(&page));
    drop(context);
    let bitmap = image::RgbaImage::from_raw(width, height, pixels)
        .ok_or("PDF bitmap dimensions are invalid")?;
    let mut output = Cursor::new(Vec::new());
    bitmap
        .write_to(&mut output, image::ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(super::PdfRaster {
        bytes: output.into_inner(),
        width,
        height,
    })
}

fn visible_bounds(page: &CGPDFPage) -> (CGRect, CGPDFBox) {
    let crop = CGPDFPage::box_rect(Some(page), CGPDFBox::CropBox);
    let media = CGPDFPage::box_rect(Some(page), CGPDFBox::MediaBox);
    let x = crop.origin.x.max(media.origin.x);
    let y = crop.origin.y.max(media.origin.y);
    let right = (crop.origin.x + crop.size.width).min(media.origin.x + media.size.width);
    let top = (crop.origin.y + crop.size.height).min(media.origin.y + media.size.height);
    if right <= x || top <= y {
        return (media, CGPDFBox::MediaBox);
    }
    (
        CGRect::new(CGPoint::new(x, y), CGSize::new(right - x, top - y)),
        CGPDFBox::CropBox,
    )
}
