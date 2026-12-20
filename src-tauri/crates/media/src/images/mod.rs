mod cutout;
mod edited;
pub mod segmentation;

pub use cutout::cut_out;
pub use edited::render_source_as;
pub use edited::render_source_png;
pub use edited::render_source_png_within;
pub use edited::validate_edit;
pub use edited::Encoding;

/// The engine never produces a PNG larger than this, whoever consumes it.
pub const MAX_PNG_BYTES: usize = 64 * 1024 * 1024;

pub struct BackgroundRemovalOutput {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

pub struct EditedImageOutput {
    pub png: Vec<u8>,
}
