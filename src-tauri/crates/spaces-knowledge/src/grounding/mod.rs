mod citations;
mod evidence;
pub mod prompt;
pub mod references;

pub use citations::validate_citation_snapshots;
pub use citations::validate_conversation_citations;
pub use evidence::{
    cite_answer, finalize_answer_citations, finalize_run_citations, number_passages,
    parse_cite_id as resolve_run_citation_id_syntax, resolve_run_citation, Reading,
    ResolvedRunCitation,
};

pub const MAX_CITATIONS: usize = 1_000;
pub const MAX_CITATION_TITLE_CHARS: usize = 512;
pub const MAX_CITATION_QUOTE_CHARS: usize = 64_000;
