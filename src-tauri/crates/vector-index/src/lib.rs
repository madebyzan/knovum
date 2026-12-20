mod arrow_batch;
mod projection;
pub mod schema;
mod store;

pub use schema::{IndexedKnowledgeChunk, TABLE_KNOWLEDGE_CHUNKS, VECTOR_COLUMN};
pub use store::{CompactionMode, KnowledgeVectorIndex, KnowledgeVectorTable};
