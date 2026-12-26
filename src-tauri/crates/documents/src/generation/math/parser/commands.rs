use super::{
    ast::{AccentKind, MathNode, MatrixKind, SpaceKind, StyleKind},
    Parser,
};
use crate::generation::math::symbols;

impl Parser<'_> {
    pub(super) fn parse_command(&mut self, depth: usize) -> MathNode {
        self.bump(); // consume '\'
        let name = self.read_command_name();
        match name.as_str() {
            "," | ":" | ";" | " " => MathNode::Space(SpaceKind::Thin),
            "!" => MathNode::Space(SpaceKind::Thin),
            "quad" => MathNode::Space(SpaceKind::Medium),
            "qquad" => MathNode::Space(SpaceKind::Quad),
            "%" | "$" | "&" | "#" | "_" | "{" | "}" => MathNode::Operator(name),
            "\\" => MathNode::Operator("; ".into()),
            "frac" | "dfrac" | "tfrac" | "cfrac" => {
                let num = self.parse_arg(depth + 1);
                let den = self.parse_arg(depth + 1);
                MathNode::Frac(num, den)
            }
            "binom" | "dbinom" | "tbinom" => {
                let top = self.parse_arg(depth + 1);
                let bottom = self.parse_arg(depth + 1);
                MathNode::Binom(top, bottom)
            }
            "sqrt" => {
                let index = self.parse_optional_bracket_arg(depth + 1);
                let body = self.parse_arg(depth + 1);
                MathNode::Sqrt { index, body }
            }
            "text" | "textrm" | "mbox" | "operatorname" => {
                MathNode::Text(self.parse_raw_braced_text())
            }
            "mathrm" | "operatorname*" => MathNode::Styled {
                style: StyleKind::Roman,
                body: self.parse_arg(depth + 1),
            },
            "mathbf" | "boldsymbol" | "bm" | "mathbb" => MathNode::Styled {
                style: StyleKind::Bold,
                body: self.parse_arg(depth + 1),
            },
            "mathit" | "mathcal" => MathNode::Styled {
                style: StyleKind::Italic,
                body: self.parse_arg(depth + 1),
            },
            "hat" | "widehat" => MathNode::Accent {
                kind: AccentKind::Hat,
                body: self.parse_arg(depth + 1),
            },
            "bar" => MathNode::Accent {
                kind: AccentKind::Bar,
                body: self.parse_arg(depth + 1),
            },
            "tilde" | "widetilde" => MathNode::Accent {
                kind: AccentKind::Tilde,
                body: self.parse_arg(depth + 1),
            },
            "vec" => MathNode::Accent {
                kind: AccentKind::Vec,
                body: self.parse_arg(depth + 1),
            },
            "dot" => MathNode::Accent {
                kind: AccentKind::Dot,
                body: self.parse_arg(depth + 1),
            },
            "ddot" => MathNode::Accent {
                kind: AccentKind::DoubleDot,
                body: self.parse_arg(depth + 1),
            },
            "overline" => MathNode::Accent {
                kind: AccentKind::Overline,
                body: self.parse_arg(depth + 1),
            },
            "underline" => MathNode::Accent {
                kind: AccentKind::Underline,
                body: self.parse_arg(depth + 1),
            },
            "left" => self.parse_delim(depth + 1),
            "right" => MathNode::Operator(self.read_delimiter()),
            "big" | "Big" | "bigg" | "Bigg" | "bigl" | "bigr" | "Bigl" | "Bigr" => {
                MathNode::Operator(self.read_delimiter())
            }
            "begin" => self.parse_environment(depth + 1),
            "displaystyle" | "textstyle" | "scriptstyle" | "limits" | "nolimits" => {
                MathNode::Group(Vec::new())
            }
            _ => {
                if let Some(symbol) = symbols::lookup(&name) {
                    MathNode::Symbol(symbol)
                } else {
                    MathNode::Text(format!("\\{name}"))
                }
            }
        }
    }

    fn read_delimiter(&mut self) -> String {
        self.skip_whitespace();
        match self.peek() {
            Some('.') => {
                self.bump();
                String::new()
            }
            Some('\\') => {
                self.bump();
                let name = self.read_command_name();
                match name.as_str() {
                    "{" | "}" | "|" => name,
                    _ => {
                        let resolved = symbols::lookup(&name).map(|symbol| symbol.unicode);
                        resolved.map_or(name, str::to_owned)
                    }
                }
            }
            Some(ch) => {
                self.bump();
                ch.to_string()
            }
            None => String::new(),
        }
    }

    fn parse_delim(&mut self, depth: usize) -> MathNode {
        let left = self.read_delimiter();
        let body = self.parse_sequence(Some("\\right"), depth);
        let right = if self.starts_with("\\right") {
            self.pos += "\\right".len();
            self.read_delimiter()
        } else {
            String::new()
        };
        MathNode::Delim { left, right, body }
    }

    fn parse_environment(&mut self, depth: usize) -> MathNode {
        let env = self.parse_raw_braced_text();
        let end_marker = format!("\\end{{{env}}}");
        let kind = match env.as_str() {
            "pmatrix" => MatrixKind::Paren,
            "bmatrix" => MatrixKind::Bracket,
            "vmatrix" | "Vmatrix" => MatrixKind::Pipe,
            "cases" => MatrixKind::Cases,
            "aligned" | "align" | "align*" | "gathered" | "split" => MatrixKind::Aligned,
            _ => MatrixKind::Plain,
        };
        let raw_body = if let Some(found) = self.rest().find(&end_marker) {
            let body = &self.rest()[..found];
            self.pos += found + end_marker.len();
            body
        } else {
            let body = self.rest();
            self.pos = self.input.len();
            body
        };
        let rows = raw_body
            .split("\\\\")
            .map(str::trim)
            .filter(|row| !row.is_empty())
            .map(|row| {
                row.split('&')
                    .map(|cell| {
                        let mut sub = Parser::new(cell.trim());
                        sub.parse_sequence(None, depth)
                    })
                    .collect()
            })
            .collect();
        MathNode::Matrix { kind, rows }
    }
}
