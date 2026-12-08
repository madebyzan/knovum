use crate::documents::generation::math::symbols::Symbol;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::documents::generation::math) enum AccentKind {
    Hat,
    Bar,
    Tilde,
    Vec,
    Dot,
    DoubleDot,
    Overline,
    Underline,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::documents::generation::math) enum StyleKind {
    Roman,
    Bold,
    Italic,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::documents::generation::math) enum SpaceKind {
    Thin,
    Medium,
    Quad,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::documents::generation::math) enum MatrixKind {
    Plain,
    Paren,
    Bracket,
    Pipe,
    Cases,
    Aligned,
}

#[derive(Clone, Debug, PartialEq)]
pub(in crate::documents::generation::math) enum MathNode {
    Ident(String),
    Number(String),
    Operator(String),
    Symbol(Symbol),
    Text(String),
    Space(SpaceKind),
    Group(Vec<MathNode>),
    Frac(Vec<MathNode>, Vec<MathNode>),
    Binom(Vec<MathNode>, Vec<MathNode>),
    Sqrt {
        index: Option<Vec<MathNode>>,
        body: Vec<MathNode>,
    },
    Script {
        base: Box<MathNode>,
        sub: Option<Vec<MathNode>>,
        sup: Option<Vec<MathNode>>,
    },
    Accent {
        kind: AccentKind,
        body: Vec<MathNode>,
    },
    Styled {
        style: StyleKind,
        body: Vec<MathNode>,
    },
    Delim {
        left: String,
        right: String,
        body: Vec<MathNode>,
    },
    Matrix {
        kind: MatrixKind,
        rows: Vec<Vec<Vec<MathNode>>>,
    },
}
