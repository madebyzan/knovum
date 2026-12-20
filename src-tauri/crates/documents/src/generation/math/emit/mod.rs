mod mathml;
mod plain;
mod typst;

use super::parser::MatrixKind;
pub(super) use mathml::to_mathml;
pub(super) use plain::{to_plain, to_runs};
pub(super) use typst::to_typst;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MathScript {
    Subscript,
    Superscript,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MathRun {
    pub text: String,
    pub italic: bool,
    pub bold: bool,
    pub script: Option<MathScript>,
}

pub(super) fn matrix_delims(kind: MatrixKind) -> (&'static str, &'static str) {
    match kind {
        MatrixKind::Plain | MatrixKind::Aligned => ("", ""),
        MatrixKind::Paren => ("(", ")"),
        MatrixKind::Bracket => ("[", "]"),
        MatrixKind::Pipe => ("|", "|"),
        MatrixKind::Cases => ("{", ""),
    }
}
