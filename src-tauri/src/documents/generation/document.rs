/// Reserved non-routable HTTPS prefix used inside workspace-rendered PDF/DOCX/HTML/PPTX files so
/// in-app readers recognize citation badges natively for hover previews and click-to-source navigation.
/// Standalone exports strip all citations before parsing, so this prefix never reaches exported files.
pub(crate) const CITATION_LINK_PREFIX: &str = "https://knovum.local/cite/";

/// Default highlight fill RGB (`#FEF08A`) shared across HTML, PDF, DOCX, and PPTX exports.
pub(crate) const DEFAULT_HIGHLIGHT_RGB: [u8; 3] = [0xFE, 0xF0, 0x8A];

/// Conversion-only semantic model. Space persistence and asset authorization stay in Spaces.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct DocumentSource {
    pub title: String,
    pub markdown: String,
    #[serde(default)]
    pub inline_citations: bool,
    pub images: Vec<ImageSource>,
    #[serde(default)]
    pub rendered_images: Vec<RenderedImage>,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ImageSource {
    pub destination: String,
    pub file: super::input::DocumentFileSource,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct RenderedImage {
    pub destination: String,
    pub bytes: Vec<u8>,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct NoteSource {
    pub title: String,
    pub content: serde_json::Value,
    pub images: Vec<ImageSource>,
    #[serde(default)]
    pub rendered_images: Vec<RenderedImage>,
}

#[derive(Debug, PartialEq)]
pub(crate) struct Document {
    pub title: String,
    pub blocks: Vec<Block>,
    pub leading_title_removed: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CalloutKind {
    Note,
    Tip,
    Important,
    Warning,
    Caution,
}

impl CalloutKind {
    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::Note => "NOTE",
            Self::Tip => "TIP",
            Self::Important => "IMPORTANT",
            Self::Warning => "WARNING",
            Self::Caution => "CAUTION",
        }
    }

    pub(crate) const fn css_name(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Tip => "tip",
            Self::Important => "important",
            Self::Warning => "warning",
            Self::Caution => "caution",
        }
    }
}

/// Semantic table cell background palette aligned with the editor and reader views.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CellTone {
    Gray,
    Yellow,
    Green,
    Blue,
    Purple,
    Pink,
    Red,
}

impl CellTone {
    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name.trim().to_ascii_lowercase().as_str() {
            "gray" | "grey" => Some(Self::Gray),
            "yellow" => Some(Self::Yellow),
            "green" => Some(Self::Green),
            "blue" => Some(Self::Blue),
            "purple" => Some(Self::Purple),
            "pink" => Some(Self::Pink),
            "red" => Some(Self::Red),
            _ => None,
        }
    }

    pub(crate) const fn rgb(self) -> [u8; 3] {
        match self {
            Self::Gray => [0xF3, 0xF4, 0xF6],
            Self::Yellow => [0xFE, 0xF9, 0xC3],
            Self::Green => [0xDC, 0xFC, 0xE7],
            Self::Blue => [0xDB, 0xEA, 0xFE],
            Self::Purple => [0xF3, 0xE8, 0xFF],
            Self::Pink => [0xFC, 0xE7, 0xF3],
            Self::Red => [0xFE, 0xE2, 0xE2],
        }
    }

    pub(crate) const fn hex(self) -> &'static str {
        match self {
            Self::Gray => "F3F4F6",
            Self::Yellow => "FEF9C3",
            Self::Green => "DCFCE7",
            Self::Blue => "DBEAFE",
            Self::Purple => "F3E8FF",
            Self::Pink => "FCE7F3",
            Self::Red => "FEE2E2",
        }
    }
}

#[derive(Debug, PartialEq)]
pub(crate) struct TocHeading {
    pub level: u8,
    pub text: String,
}

#[derive(Debug, PartialEq)]
pub(crate) enum Block {
    Paragraph(Vec<Inline>),
    Heading {
        level: u8,
        content: Vec<Inline>,
    },
    Quote(Vec<Block>),
    Callout {
        kind: CalloutKind,
        blocks: Vec<Block>,
    },
    Toggle {
        summary: String,
        blocks: Vec<Block>,
    },
    Toc(Vec<TocHeading>),
    Code {
        language: String,
        text: String,
    },
    List {
        start: Option<u64>,
        items: Vec<Vec<Block>>,
    },
    Table(Table),
    Math(String),
    Rule,
}

#[derive(Debug, PartialEq)]
pub(crate) struct TableCell {
    pub content: Vec<Inline>,
    pub tone: Option<CellTone>,
    pub alignment: Option<Alignment>,
}

impl TableCell {
    pub(crate) fn effective_alignment(&self, column: Alignment) -> Alignment {
        self.alignment.unwrap_or(column)
    }
}

#[derive(Debug, PartialEq)]
pub(crate) struct Table {
    pub alignments: Vec<Alignment>,
    pub header: Vec<TableCell>,
    pub rows: Vec<Vec<TableCell>>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Alignment {
    Left,
    Center,
    Right,
}

impl Alignment {
    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name.trim().to_ascii_lowercase().as_str() {
            "left" => Some(Self::Left),
            "center" => Some(Self::Center),
            "right" => Some(Self::Right),
            _ => None,
        }
    }
}

#[derive(Debug, PartialEq)]
pub(crate) enum Inline {
    Text(String),
    Strong(Vec<Inline>),
    Emphasis(Vec<Inline>),
    Strike(Vec<Inline>),
    Underline(Vec<Inline>),
    Highlight {
        color: Option<[u8; 3]>,
        content: Vec<Inline>,
    },
    Color {
        rgb: [u8; 3],
        content: Vec<Inline>,
    },
    Subscript(Vec<Inline>),
    Superscript(Vec<Inline>),
    Code(String),
    Math(String),
    DisplayMath(String),
    Link {
        url: String,
        content: Vec<Inline>,
    },
    Image {
        destination: String,
        alt: Vec<Inline>,
    },
    Citation(u32),
    Task(bool),
    SoftBreak,
    HardBreak,
}
