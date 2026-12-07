use super::{matrix_delims, MathRun, MathScript};
use crate::documents::generation::math::{
    parser::{AccentKind, MathNode, StyleKind},
    symbols::SymbolKind,
};

pub(in crate::documents::generation::math) fn to_runs(nodes: &[MathNode]) -> Vec<MathRun> {
    let mut runs = Vec::new();
    collect_runs(nodes, false, false, None, &mut runs);
    coalesce_runs(runs)
}

pub(in crate::documents::generation::math) fn to_plain(nodes: &[MathNode]) -> String {
    let runs = to_runs(nodes);
    let mut out = String::new();
    for run in runs {
        match run.script {
            Some(MathScript::Superscript) => push_unicode_script(&mut out, &run.text, true),
            Some(MathScript::Subscript) => push_unicode_script(&mut out, &run.text, false),
            None => out.push_str(&run.text),
        }
    }
    out
}

fn collect_runs(
    nodes: &[MathNode],
    bold: bool,
    force_roman: bool,
    script: Option<MathScript>,
    out: &mut Vec<MathRun>,
) {
    for node in nodes {
        match node {
            MathNode::Ident(value) => push_run(out, value, !force_roman, bold, script),
            MathNode::Number(value) => push_run(out, value, false, bold, script),
            MathNode::Operator(value) => {
                let spaced = matches!(value.as_str(), "+" | "−" | "=" | "<" | ">" | "|");
                if spaced && script.is_none() {
                    push_run(out, &format!(" {value} "), false, bold, script);
                } else {
                    push_run(out, value, false, bold, script);
                }
            }
            MathNode::Symbol(symbol) => {
                let italic = matches!(symbol.kind, SymbolKind::Ident) && !force_roman;
                let text = if matches!(symbol.kind, SymbolKind::Operator) && script.is_none() {
                    format!(" {} ", symbol.unicode)
                } else {
                    symbol.unicode.to_owned()
                };
                push_run(out, &text, italic, bold, script);
            }
            MathNode::Text(value) => push_run(out, value, false, bold, script),
            MathNode::Space(_) => push_run(out, " ", false, bold, script),
            MathNode::Group(children) => collect_runs(children, bold, force_roman, script, out),
            MathNode::Frac(num, den) => {
                let wrap_num = needs_parens(num);
                let wrap_den = needs_parens(den);
                if wrap_num {
                    push_run(out, "(", false, bold, script);
                }
                collect_runs(num, bold, force_roman, script, out);
                if wrap_num {
                    push_run(out, ")", false, bold, script);
                }
                push_run(out, " / ", false, bold, script);
                if wrap_den {
                    push_run(out, "(", false, bold, script);
                }
                collect_runs(den, bold, force_roman, script, out);
                if wrap_den {
                    push_run(out, ")", false, bold, script);
                }
            }
            MathNode::Binom(top, bottom) => {
                push_run(out, "C(", false, bold, script);
                collect_runs(top, bold, force_roman, script, out);
                push_run(out, ", ", false, bold, script);
                collect_runs(bottom, bold, force_roman, script, out);
                push_run(out, ")", false, bold, script);
            }
            MathNode::Sqrt { index, body } => {
                if let Some(idx) = index {
                    collect_runs(idx, bold, force_roman, Some(MathScript::Superscript), out);
                }
                push_run(out, "√(", false, bold, script);
                collect_runs(body, bold, force_roman, script, out);
                push_run(out, ")", false, bold, script);
            }
            MathNode::Script { base, sub, sup } => {
                collect_runs(
                    std::slice::from_ref(base.as_ref()),
                    bold,
                    force_roman,
                    script,
                    out,
                );
                if let Some(sub) = sub {
                    collect_runs(
                        sub,
                        bold,
                        force_roman,
                        script.or(Some(MathScript::Subscript)),
                        out,
                    );
                }
                if let Some(sup) = sup {
                    collect_runs(
                        sup,
                        bold,
                        force_roman,
                        script.or(Some(MathScript::Superscript)),
                        out,
                    );
                }
            }
            MathNode::Accent { kind, body } => {
                collect_runs(body, bold, force_roman, script, out);
                let combining = match kind {
                    AccentKind::Hat => "\u{0302}",
                    AccentKind::Bar | AccentKind::Overline => "\u{0304}",
                    AccentKind::Tilde => "\u{0303}",
                    AccentKind::Vec => "\u{20d7}",
                    AccentKind::Dot => "\u{0307}",
                    AccentKind::DoubleDot => "\u{0308}",
                    AccentKind::Underline => "\u{0332}",
                };
                push_run(out, combining, false, bold, script);
            }
            MathNode::Styled { style, body } => match style {
                StyleKind::Roman => collect_runs(body, bold, true, script, out),
                StyleKind::Bold => collect_runs(body, true, true, script, out),
                StyleKind::Italic => collect_runs(body, bold, false, script, out),
            },
            MathNode::Delim { left, right, body } => {
                if !left.is_empty() {
                    push_run(out, left, false, bold, script);
                }
                collect_runs(body, bold, force_roman, script, out);
                if !right.is_empty() {
                    push_run(out, right, false, bold, script);
                }
            }
            MathNode::Matrix { kind, rows } => {
                let (left, right) = matrix_delims(*kind);
                if !left.is_empty() {
                    push_run(out, left, false, bold, script);
                }
                for (row_idx, row) in rows.iter().enumerate() {
                    if row_idx > 0 {
                        push_run(out, "; ", false, bold, script);
                    }
                    for (col_idx, cell) in row.iter().enumerate() {
                        if col_idx > 0 {
                            push_run(out, ", ", false, bold, script);
                        }
                        collect_runs(cell, bold, force_roman, script, out);
                    }
                }
                if !right.is_empty() {
                    push_run(out, right, false, bold, script);
                }
            }
        }
    }
}

fn push_run(
    out: &mut Vec<MathRun>,
    text: &str,
    italic: bool,
    bold: bool,
    script: Option<MathScript>,
) {
    if text.is_empty() {
        return;
    }
    out.push(MathRun {
        text: text.to_owned(),
        italic,
        bold,
        script,
    });
}

fn coalesce_runs(runs: Vec<MathRun>) -> Vec<MathRun> {
    let mut merged: Vec<MathRun> = Vec::with_capacity(runs.len());
    for run in runs {
        if let Some(last) = merged.last_mut() {
            if last.italic == run.italic && last.bold == run.bold && last.script == run.script {
                last.text.push_str(&run.text);
                continue;
            }
        }
        merged.push(run);
    }
    for run in &mut merged {
        while run.text.contains("  ") {
            run.text = run.text.replace("  ", " ");
        }
    }
    if let Some(first) = merged.first_mut() {
        let trimmed = first.text.trim_start().to_owned();
        first.text = trimmed;
    }
    if let Some(last) = merged.last_mut() {
        let trimmed = last.text.trim_end().to_owned();
        last.text = trimmed;
    }
    merged
        .into_iter()
        .filter(|run| !run.text.is_empty())
        .collect()
}

fn needs_parens(nodes: &[MathNode]) -> bool {
    nodes.len() > 1
}

fn push_unicode_script(out: &mut String, text: &str, sup: bool) {
    let mapped: Option<String> = text
        .chars()
        .map(|ch| if sup { to_sup(ch) } else { to_sub(ch) })
        .collect();
    if let Some(pretty) = mapped {
        out.push_str(&pretty);
    } else {
        out.push(if sup { '^' } else { '_' });
        if text.chars().count() > 1 {
            out.push('(');
            out.push_str(text);
            out.push(')');
        } else {
            out.push_str(text);
        }
    }
}

fn to_sup(ch: char) -> Option<char> {
    Some(match ch {
        '0' => '⁰',
        '1' => '¹',
        '2' => '²',
        '3' => '³',
        '4' => '⁴',
        '5' => '⁵',
        '6' => '⁶',
        '7' => '⁷',
        '8' => '⁸',
        '9' => '⁹',
        '+' => '⁺',
        '-' | '−' => '⁻',
        '=' => '⁼',
        '(' => '⁽',
        ')' => '⁾',
        'n' => 'ⁿ',
        'i' => 'ⁱ',
        _ => return None,
    })
}

fn to_sub(ch: char) -> Option<char> {
    Some(match ch {
        '0' => '₀',
        '1' => '₁',
        '2' => '₂',
        '3' => '₃',
        '4' => '₄',
        '5' => '₅',
        '6' => '₆',
        '7' => '₇',
        '8' => '₈',
        '9' => '₉',
        '+' => '₊',
        '-' | '−' => '₋',
        '=' => '₌',
        '(' => '₍',
        ')' => '₎',
        'a' => 'ₐ',
        'e' => 'ₑ',
        'h' => 'ₕ',
        'i' => 'ᵢ',
        'j' => 'ⱼ',
        'k' => 'ₖ',
        'l' => 'ₗ',
        'm' => 'ₘ',
        'n' => 'ₙ',
        'o' => 'ₒ',
        'p' => 'ₚ',
        'r' => 'ᵣ',
        's' => 'ₛ',
        't' => 'ₜ',
        'u' => 'ᵤ',
        'v' => 'ᵥ',
        'x' => 'ₓ',
        _ => return None,
    })
}
