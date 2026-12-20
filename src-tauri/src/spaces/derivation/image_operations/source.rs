/// The pixels an image operation works on: what the user currently sees,
/// already rendered by the engine within its own PNG ceiling.
pub struct SourceImage {
    pub bytes: Vec<u8>,
}

impl From<knovum_media::images::EditedImageOutput> for SourceImage {
    fn from(output: knovum_media::images::EditedImageOutput) -> Self {
        Self { bytes: output.png }
    }
}
