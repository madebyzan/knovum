mod ast;
mod commands;

pub(super) use ast::{AccentKind, MathNode, MatrixKind, SpaceKind, StyleKind};

const MAX_DEPTH: usize = 32;

pub(super) fn parse(input: &str) -> Vec<MathNode> {
    let mut parser = Parser::new(input);
    parser.parse_sequence(None, 0)
}

pub(super) struct Parser<'a> {
    pub(super) input: &'a str,
    pub(super) pos: usize,
}

impl<'a> Parser<'a> {
    pub(super) fn new(input: &'a str) -> Self {
        Self { input, pos: 0 }
    }

    pub(super) fn rest(&self) -> &'a str {
        &self.input[self.pos..]
    }

    pub(super) fn peek(&self) -> Option<char> {
        self.rest().chars().next()
    }

    pub(super) fn bump(&mut self) -> Option<char> {
        let ch = self.peek()?;
        self.pos += ch.len_utf8();
        Some(ch)
    }

    pub(super) fn skip_whitespace(&mut self) {
        while let Some(ch) = self.peek() {
            if ch.is_whitespace() {
                self.bump();
            } else {
                break;
            }
        }
    }

    pub(super) fn starts_with(&self, needle: &str) -> bool {
        self.rest().starts_with(needle)
    }

    pub(super) fn parse_sequence(&mut self, stop: Option<&str>, depth: usize) -> Vec<MathNode> {
        if depth > MAX_DEPTH {
            return vec![MathNode::Text(self.rest().to_owned())];
        }
        let mut nodes = Vec::new();
        while !self.rest().is_empty() {
            self.skip_whitespace();
            if self.rest().is_empty() {
                break;
            }
            if let Some(end) = stop {
                if self.starts_with(end) {
                    break;
                }
            }
            if stop == Some("}") && self.peek() == Some('}') {
                break;
            }
            if let Some(node) = self.parse_atom_with_scripts(depth) {
                nodes.push(node);
            }
        }
        nodes
    }

    fn parse_atom_with_scripts(&mut self, depth: usize) -> Option<MathNode> {
        let mut base = self.parse_atom(depth)?;
        let mut sub: Option<Vec<MathNode>> = None;
        let mut sup: Option<Vec<MathNode>> = None;
        loop {
            self.skip_whitespace();
            match self.peek() {
                Some('_') if sub.is_none() => {
                    self.bump();
                    sub = Some(self.parse_arg(depth + 1));
                }
                Some('^') if sup.is_none() => {
                    self.bump();
                    sup = Some(self.parse_arg(depth + 1));
                }
                Some('\'') => {
                    self.bump();
                    let prime = MathNode::Operator("′".into());
                    sup.get_or_insert_with(Vec::new).push(prime);
                }
                _ => break,
            }
        }
        if sub.is_some() || sup.is_some() {
            base = MathNode::Script {
                base: Box::new(base),
                sub,
                sup,
            };
        }
        Some(base)
    }

    fn parse_atom(&mut self, depth: usize) -> Option<MathNode> {
        self.skip_whitespace();
        let ch = self.peek()?;
        match ch {
            '{' => Some(MathNode::Group(self.parse_braced(depth + 1))),
            '}' => {
                self.bump();
                None
            }
            '\\' => Some(self.parse_command(depth)),
            '0'..='9' => Some(MathNode::Number(self.read_number())),
            'a'..='z' | 'A'..='Z' => {
                self.bump();
                Some(MathNode::Ident(ch.to_string()))
            }
            '-' => {
                self.bump();
                Some(MathNode::Operator("−".into()))
            }
            '+' | '=' | '<' | '>' | '/' | ',' | ';' | ':' | '!' | '|' | '(' | ')' | '[' | ']'
            | '*' => {
                self.bump();
                Some(MathNode::Operator(ch.to_string()))
            }
            '_' | '^' => {
                self.bump();
                Some(MathNode::Operator(ch.to_string()))
            }
            _ => {
                self.bump();
                Some(MathNode::Text(ch.to_string()))
            }
        }
    }

    fn read_number(&mut self) -> String {
        let start = self.pos;
        let mut seen_dot = false;
        while let Some(ch) = self.peek() {
            if ch.is_ascii_digit() {
                self.bump();
            } else if ch == '.' && !seen_dot {
                seen_dot = true;
                self.bump();
            } else {
                break;
            }
        }
        self.input[start..self.pos].to_owned()
    }

    fn parse_braced(&mut self, depth: usize) -> Vec<MathNode> {
        if self.peek() != Some('{') {
            return Vec::new();
        }
        self.bump();
        let content = self.parse_sequence(Some("}"), depth);
        if self.peek() == Some('}') {
            self.bump();
        }
        content
    }

    pub(super) fn parse_arg(&mut self, depth: usize) -> Vec<MathNode> {
        self.skip_whitespace();
        if self.peek() == Some('{') {
            self.parse_braced(depth)
        } else if let Some(atom) = self.parse_atom(depth) {
            vec![atom]
        } else {
            Vec::new()
        }
    }

    pub(super) fn parse_optional_bracket_arg(&mut self, depth: usize) -> Option<Vec<MathNode>> {
        self.skip_whitespace();
        if self.peek() != Some('[') {
            return None;
        }
        self.bump();
        let content = self.parse_sequence(Some("]"), depth);
        if self.peek() == Some(']') {
            self.bump();
        }
        Some(content)
    }

    pub(super) fn parse_raw_braced_text(&mut self) -> String {
        self.skip_whitespace();
        if self.peek() != Some('{') {
            return self.bump().map_or_else(String::new, |ch| ch.to_string());
        }
        self.bump();
        let mut depth = 1usize;
        let start = self.pos;
        let mut end = start;
        while let Some(ch) = self.bump() {
            match ch {
                '\\' => {
                    let _ = self.bump();
                    end = self.pos;
                }
                '{' => {
                    depth += 1;
                    end = self.pos;
                }
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                    end = self.pos;
                }
                _ => end = self.pos,
            }
        }
        self.input[start..end].to_owned()
    }

    pub(super) fn read_command_name(&mut self) -> String {
        let start = self.pos;
        if let Some(ch) = self.peek() {
            if ch.is_ascii_alphabetic() {
                while self.peek().is_some_and(|c| c.is_ascii_alphabetic()) {
                    self.bump();
                }
            } else {
                self.bump();
            }
        }
        self.input[start..self.pos].to_owned()
    }
}
