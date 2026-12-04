const CLIENT_READ_TOOLS: &[&str] = &[
    "list_space_resources",
    "search_knowledge",
    "read_node",
    "read_node_chunks",
];
const CLIENT_WRITE_TOOLS: &[&str] = &[
    "list_space_actions",
    "query_space_action",
    "invoke_space_action",
    "get_run",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum ToolSurface {
    DesktopAgent,
    ClientRead,
    ClientWrite,
}

impl ToolSurface {
    pub(super) fn offers(self, name: &str) -> bool {
        match self {
            Self::DesktopAgent => true,
            Self::ClientRead => CLIENT_READ_TOOLS.contains(&name),
            Self::ClientWrite => {
                CLIENT_READ_TOOLS.contains(&name) || CLIENT_WRITE_TOOLS.contains(&name)
            }
        }
    }
}
