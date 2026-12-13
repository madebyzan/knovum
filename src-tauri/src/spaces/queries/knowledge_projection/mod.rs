mod chunks;
mod chunks_outline;
pub(crate) mod contents;
mod excerpt;
mod history;
mod node;
mod object_types;
mod provenance;
mod relations;
mod search;
mod search_fusion;
mod search_lexical;
mod spaces;
pub(crate) mod structure;
mod structure_membership;

pub(crate) use chunks::{load_node_chunks, ChunkReadFilter};
pub(crate) use contents::{list_contents, list_nodes, ContentsPage, NodeListFilter};
pub(crate) use history::list_knowledge_events;
pub(crate) use node::{load_node, load_node_record};
pub(crate) use object_types::list_object_types;
pub(crate) use provenance::list_provenance;
pub(crate) use relations::{find_relation_path, list_relations};
pub(crate) use search::{
    embed_search_query, search_knowledge, search_knowledge_hybrid,
    search_knowledge_hybrid_with_vector, SearchFilter, SearchOutputMode,
};
pub(crate) use spaces::{list_allowed_spaces, list_spaces, require_active_space};
pub(crate) use structure::load_structure_overview;
pub(crate) use structure_membership::load_single_node_membership;

#[cfg(test)]
mod tests;
