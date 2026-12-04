use crate::documents::generation::math::parser::{
    AccentKind, MathNode, MatrixKind, SpaceKind, StyleKind,
};

/// Emits injection-safe Typst math markup built exclusively from the parsed AST.
/// All user text and unknown commands are emitted as quoted strings, never raw Typst code.
pub(in crate::documents::generation::math) fn to_typst(
    nodes: &[MathNode],
    display: bool,
) -> String {
    let mut inner = String::new();
    write_typst_seq(&mut inner, nodes);
    if inner.trim().is_empty() {
        return String::new();
    }
    if display {
        format!("$ {inner} $")
    } else {
        format!("${inner}$")
    }
}

fn write_typst_seq(out: &mut String, nodes: &[MathNode]) {
    for (index, node) in nodes.iter().enumerate() {
        if index > 0 {
            out.push(' ');
        }
        write_typst_node(out, node);
    }
}

fn write_typst_node(out: &mut String, node: &MathNode) {
    match node {
        MathNode::Ident(value) => {
            if value.len() == 1 && value.chars().all(|c| c.is_ascii_alphabetic()) {
                out.push_str(value);
            } else {
                out.push_str(&typst_quoted(value));
            }
        }
        MathNode::Number(value) => out.push_str(value),
        MathNode::Operator(value) => match value.as_str() {
            "−" | "-" => out.push('-'),
            "+" | "=" | "<" | ">" | "," | ";" | ":" | "!" | "*" => out.push_str(value),
            "|" => out.push_str("bar.v"),
            "(" => out.push_str("paren.l"),
            ")" => out.push_str("paren.r"),
            "[" => out.push_str("bracket.l"),
            "]" => out.push_str("bracket.r"),
            "/" => out.push_str("slash"),
            "′" => out.push('\''),
            "{" => out.push_str("brace.l"),
            "}" => out.push_str("brace.r"),
            _ => out.push_str(&typst_quoted(value)),
        },
        MathNode::Symbol(symbol) => out.push_str(symbol.typst),
        MathNode::Text(value) => out.push_str(&typst_quoted(value)),
        MathNode::Space(kind) => out.push_str(match kind {
            SpaceKind::Thin => "thin",
            SpaceKind::Medium => "quad",
            SpaceKind::Quad => "wide",
        }),
        MathNode::Group(children) => {
            out.push('(');
            write_typst_seq(out, children);
            out.push(')');
        }
        MathNode::Frac(num, den) => {
            out.push_str("frac(");
            write_typst_seq(out, num);
            out.push_str(", ");
            write_typst_seq(out, den);
            out.push(')');
        }
        MathNode::Binom(top, bottom) => {
            out.push_str("binom(");
            write_typst_seq(out, top);
            out.push_str(", ");
            write_typst_seq(out, bottom);
            out.push(')');
        }
        MathNode::Sqrt { index, body } => match index {
            Some(idx) => {
                out.push_str("root(");
                write_typst_seq(out, idx);
                out.push_str(", ");
                write_typst_seq(out, body);
                out.push(')');
            }
            None => {
                out.push_str("sqrt(");
                write_typst_seq(out, body);
                out.push(')');
            }
        },
        MathNode::Script { base, sub, sup } => {
            write_typst_node(out, base);
            if let Some(sub) = sub {
                out.push_str("_(");
                write_typst_seq(out, sub);
                out.push(')');
            }
            if let Some(sup) = sup {
                out.push_str("^(");
                write_typst_seq(out, sup);
                out.push(')');
            }
        }
        MathNode::Accent { kind, body } => {
            let func = match kind {
                AccentKind::Hat => "hat",
                AccentKind::Bar => "macron",
                AccentKind::Tilde => "tilde",
                AccentKind::Vec => "arrow",
                AccentKind::Dot => "dot",
                AccentKind::DoubleDot => "dot.double",
                AccentKind::Overline => "overline",
                AccentKind::Underline => "underline",
            };
            out.push_str(func);
            out.push('(');
            write_typst_seq(out, body);
            out.push(')');
        }
        MathNode::Styled { style, body } => {
            let func = match style {
                StyleKind::Roman => "upright",
                StyleKind::Bold => "bold",
                StyleKind::Italic => "italic",
            };
            out.push_str(func);
            out.push('(');
            write_typst_seq(out, body);
            out.push(')');
        }
        MathNode::Delim { left, right, body } => {
            out.push_str("lr(");
            if !left.is_empty() {
                out.push_str(&typst_delim(left));
                out.push(' ');
            }
            write_typst_seq(out, body);
            if !right.is_empty() {
                out.push(' ');
                out.push_str(&typst_delim(right));
            }
            out.push(')');
        }
        MathNode::Matrix { kind, rows } => {
            let func = match kind {
                MatrixKind::Cases => "cases(",
                MatrixKind::Aligned => "grid(columns: auto, ",
                MatrixKind::Paren => "mat(delim: \"(\", ",
                MatrixKind::Bracket => "mat(delim: \"[\", ",
                MatrixKind::Pipe => "mat(delim: \"|\", ",
                MatrixKind::Plain => "mat(delim: none, ",
            };
            out.push_str(func);
            for (row_idx, row) in rows.iter().enumerate() {
                if row_idx > 0 {
                    out.push_str(if matches!(kind, MatrixKind::Cases) {
                        ", "
                    } else {
                        "; "
                    });
                }
                for (col_idx, cell) in row.iter().enumerate() {
                    if col_idx > 0 {
                        out.push_str(if matches!(kind, MatrixKind::Cases) {
                            " & "
                        } else {
                            ", "
                        });
                    }
                    write_typst_seq(out, cell);
                }
            }
            out.push(')');
        }
    }
}

fn typst_quoted(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
        .replace('\t', "\\t");
    format!("\"{escaped}\"")
}

fn typst_delim(value: &str) -> String {
    match value {
        "(" | ")" | "[" | "]" | "|" => value.to_owned(),
        "{" => "brace.l".into(),
        "}" => "brace.r".into(),
        "⟨" => "chevron.l".into(),
        "⟩" => "chevron.r".into(),
        "⌊" => "floor.l".into(),
        "⌋" => "floor.r".into(),
        "⌈" => "ceil.l".into(),
        "⌉" => "ceil.r".into(),
        "‖" => "bar.v.double".into(),
        _ => typst_quoted(value),
    }
}
