pub mod chunk_loader;
mod current_chunks;
pub mod generation;
mod generation_build;
mod global_search;
pub mod hybrid;
pub mod index_state;
pub mod index_writer;
pub mod indexing_control;
pub mod invalidation_outbox;
pub mod lexical;
pub mod predicates;
pub mod rebuild;
pub mod related;
pub mod retired_generations;
pub mod search;
pub mod search_control;
mod validation;

pub use rebuild::index_space;

#[cfg(test)]
mod tests;
