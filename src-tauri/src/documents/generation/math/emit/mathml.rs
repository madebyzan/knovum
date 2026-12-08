use super::matrix_delims;
use crate::documents::generation::math::{
    parser::{AccentKind, MathNode, SpaceKind, StyleKind},
    symbols::SymbolKind,
};

pub(in crate::documents::generation::math) fn to_mathml(
    nodes: &[MathNode],
    display: bool,
) -> String {
    let mode = if display { "block" } else { "inline" };
    let mut out =
        format!("<math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"{mode}\"><mrow>");
    write_mathml_seq(&mut out, nodes);
    out.push_str("</mrow></math>");
    out
}

fn write_mathml_seq(out: &mut String, nodes: &[MathNode]) {
    for node in nodes {
        write_mathml_node(out, node);
    }
}

fn write_mathml_group(out: &mut String, nodes: &[MathNode]) {
    if nodes.len() == 1 {
        write_mathml_node(out, &nodes[0]);
    } else {
        out.push_str("<mrow>");
        write_mathml_seq(out, nodes);
        out.push_str("</mrow>");
    }
}

fn write_mathml_node(out: &mut String, node: &MathNode) {
    match node {
        MathNode::Ident(value) => {
            out.push_str("<mi>");
            push_xml(out, value);
            out.push_str("</mi>");
        }
        MathNode::Number(value) => {
            out.push_str("<mn>");
            push_xml(out, value);
            out.push_str("</mn>");
        }
        MathNode::Operator(value) => {
            out.push_str("<mo>");
            push_xml(out, value);
            out.push_str("</mo>");
        }
        MathNode::Symbol(symbol) => match symbol.kind {
            SymbolKind::Ident => {
                out.push_str("<mi>");
                push_xml(out, symbol.unicode);
                out.push_str("</mi>");
            }
            SymbolKind::Operator => {
                out.push_str("<mo>");
                push_xml(out, symbol.unicode);
                out.push_str("</mo>");
            }
            SymbolKind::Function => {
                out.push_str("<mi mathvariant=\"normal\">");
                push_xml(out, symbol.unicode);
                out.push_str("</mi>");
            }
        },
        MathNode::Text(value) => {
            out.push_str("<mtext>");
            push_xml(out, value);
            out.push_str("</mtext>");
        }
        MathNode::Space(kind) => {
            let width = match kind {
                SpaceKind::Thin => "0.167em",
                SpaceKind::Medium => "0.5em",
                SpaceKind::Quad => "1em",
            };
            out.push_str(&format!("<mspace width=\"{width}\"/>"));
        }
        MathNode::Group(children) => write_mathml_group(out, children),
        MathNode::Frac(num, den) => {
            out.push_str("<mfrac>");
            write_mathml_group(out, num);
            write_mathml_group(out, den);
            out.push_str("</mfrac>");
        }
        MathNode::Binom(top, bottom) => {
            out.push_str("<mrow><mo>(</mo><mfrac linethickness=\"0\">");
            write_mathml_group(out, top);
            write_mathml_group(out, bottom);
            out.push_str("</mfrac><mo>)</mo></mrow>");
        }
        MathNode::Sqrt { index, body } => match index {
            Some(idx) => {
                out.push_str("<mroot>");
                write_mathml_group(out, body);
                write_mathml_group(out, idx);
                out.push_str("</mroot>");
            }
            None => {
                out.push_str("<msqrt>");
                write_mathml_seq(out, body);
                out.push_str("</msqrt>");
            }
        },
        MathNode::Script { base, sub, sup } => match (sub, sup) {
            (Some(sub), Some(sup)) => {
                out.push_str("<msubsup>");
                write_mathml_node(out, base);
                write_mathml_group(out, sub);
                write_mathml_group(out, sup);
                out.push_str("</msubsup>");
            }
            (Some(sub), None) => {
                out.push_str("<msub>");
                write_mathml_node(out, base);
                write_mathml_group(out, sub);
                out.push_str("</msub>");
            }
            (None, Some(sup)) => {
                out.push_str("<msup>");
                write_mathml_node(out, base);
                write_mathml_group(out, sup);
                out.push_str("</msup>");
            }
            (None, None) => write_mathml_node(out, base),
        },
        MathNode::Accent { kind, body } => {
            let (tag, mark) = match kind {
                AccentKind::Hat => ("mover", "^"),
                AccentKind::Bar | AccentKind::Overline => ("mover", "¯"),
                AccentKind::Tilde => ("mover", "~"),
                AccentKind::Vec => ("mover", "→"),
                AccentKind::Dot => ("mover", "˙"),
                AccentKind::DoubleDot => ("mover", "¨"),
                AccentKind::Underline => ("munder", "_"),
            };
            out.push_str(&format!("<{tag} accent=\"true\">"));
            write_mathml_group(out, body);
            out.push_str("<mo>");
            push_xml(out, mark);
            out.push_str(&format!("</mo></{tag}>"));
        }
        MathNode::Styled { style, body } => {
            let variant = match style {
                StyleKind::Roman => "normal",
                StyleKind::Bold => "bold",
                StyleKind::Italic => "italic",
            };
            out.push_str(&format!("<mstyle mathvariant=\"{variant}\">"));
            write_mathml_seq(out, body);
            out.push_str("</mstyle>");
        }
        MathNode::Delim { left, right, body } => {
            out.push_str("<mrow>");
            if !left.is_empty() {
                out.push_str("<mo stretchy=\"true\">");
                push_xml(out, left);
                out.push_str("</mo>");
            }
            write_mathml_seq(out, body);
            if !right.is_empty() {
                out.push_str("<mo stretchy=\"true\">");
                push_xml(out, right);
                out.push_str("</mo>");
            }
            out.push_str("</mrow>");
        }
        MathNode::Matrix { kind, rows } => {
            let (left, right) = matrix_delims(*kind);
            out.push_str("<mrow>");
            if !left.is_empty() {
                out.push_str(&format!("<mo stretchy=\"true\">{left}</mo>"));
            }
            out.push_str("<mtable>");
            for row in rows {
                out.push_str("<mtr>");
                for cell in row {
                    out.push_str("<mtd>");
                    write_mathml_seq(out, cell);
                    out.push_str("</mtd>");
                }
                out.push_str("</mtr>");
            }
            out.push_str("</mtable>");
            if !right.is_empty() {
                out.push_str(&format!("<mo stretchy=\"true\">{right}</mo>"));
            }
            out.push_str("</mrow>");
        }
    }
}

fn push_xml(out: &mut String, value: &str) {
    for ch in value.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
}
