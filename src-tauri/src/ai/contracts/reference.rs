//! Reference media in the forms an API accepts.
//!
//! Image and video generation both hand reference pictures to a provider, so
//! the vocabulary those pictures travel in lives here, shared by the two.

/// A source rendered as the user currently sees it, before it is delivered.
/// References always travel as PNG, because that is what the Space renders from
/// an asset and its edit.
#[derive(Debug, Clone)]
pub struct ImageReference {
    pub png: Vec<u8>,
}

/// A form an API accepts reference media in. An adapter lists the forms it
/// takes, most preferred first; the shared layer resolves the first one it can
/// actually produce and reports the rest as unavailable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MediaForm {
    /// The API fetches the media from a URL the user's object storage publishes.
    PublicUrl,
    /// The media travels in the request body as a `data:` URI.
    InlineBase64,
}

/// Reference media in the form its adapter asked for.
#[derive(Debug, Clone)]
pub enum MediaReference {
    PublicUrl { url: String },
    DataUri { uri: String },
}

impl MediaReference {
    /// The base64 payload for an API field that takes pixels rather than a URI.
    pub fn base64_payload(&self) -> Option<&str> {
        match self {
            Self::DataUri { uri } => uri.split_once(";base64,").map(|(_, payload)| payload),
            Self::PublicUrl { .. } => None,
        }
    }

    /// The value for an API field that takes a URL or a data URI unchanged.
    pub fn as_location(&self) -> &str {
        match self {
            Self::PublicUrl { url } => url,
            Self::DataUri { uri } => uri,
        }
    }
}
