pub(super) const READ_SCOPE: &str = "space:read";
pub(super) const WRITE_SCOPE: &str = "space:write";
pub(super) const SUPPORTED_SCOPES: [&str; 2] = [READ_SCOPE, WRITE_SCOPE];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum ClientScope {
    Read,
    ReadWrite,
}

impl ClientScope {
    /// An absent or empty scope asks for the least privilege; an unknown scope is refused.
    pub(super) fn parse(requested: Option<&str>) -> Option<Self> {
        let mut scope = Self::Read;
        for value in requested.unwrap_or_default().split_whitespace() {
            match value {
                READ_SCOPE => {}
                WRITE_SCOPE => scope = Self::ReadWrite,
                _ => return None,
            }
        }
        Some(scope)
    }

    pub(super) fn from_write(can_write: bool) -> Self {
        if can_write {
            Self::ReadWrite
        } else {
            Self::Read
        }
    }

    pub(super) fn can_write(self) -> bool {
        self == Self::ReadWrite
    }

    pub(super) fn values(self) -> Vec<&'static str> {
        match self {
            Self::Read => vec![READ_SCOPE],
            Self::ReadWrite => vec![READ_SCOPE, WRITE_SCOPE],
        }
    }

    /// A refresh cannot ask for more than the person approved.
    pub(super) fn allows(self, requested: Self) -> bool {
        self == Self::ReadWrite || requested == Self::Read
    }
}
