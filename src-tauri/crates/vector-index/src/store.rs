use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

use arrow_array::{RecordBatch, RecordBatchIterator};
use futures::TryStreamExt;
use knovum_foundation::{app_paths::AppPaths, host_ports::MaintenanceGate};
use lancedb::{
    connect,
    index::Index,
    query::{ExecutableQuery, QueryBase, Select},
    table::{CompactionOptions, OptimizeAction},
    Connection, Table,
};
use serde_json::Value;
use tokio::sync::OnceCell;

use crate::{
    arrow_batch::records_to_batch,
    projection::{extract_source_vectors, project_search_matches},
    schema::{IndexedKnowledgeChunk, TABLE_KNOWLEDGE_CHUNKS, VECTOR_COLUMN},
};

static RETRIEVAL_DATABASE: OnceCell<Connection> = OnceCell::const_new();

#[derive(Clone)]
pub struct KnowledgeVectorIndex {
    connection: Connection,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CompactionMode {
    Incremental,
    MaterializeAllDeletions,
}

#[derive(Clone)]
pub struct KnowledgeVectorTable {
    table: Table,
}

impl KnowledgeVectorIndex {
    pub async fn connect_cached(
        paths: &dyn AppPaths,
        maintenance_gate: &dyn MaintenanceGate,
    ) -> Result<Self, String> {
        let connection = RETRIEVAL_DATABASE
            .get_or_try_init(|| async {
                maintenance_gate.ready().await?;
                let path = Self::retrieval_dir(paths)?;
                tokio::fs::create_dir_all(&path).await.map_err(|error| {
                    format!("Failed to create retrieval index directory: {error}")
                })?;
                connect(path.to_string_lossy().as_ref())
                    .manifest_enabled(false)
                    .namespace_client_properties([
                        ("manifest_enabled", "false"),
                        ("dir_listing_enabled", "true"),
                        ("dir_listing_to_manifest_migration_enabled", "false"),
                    ])
                    .execute()
                    .await
                    .map_err(|error| format!("Failed to open LanceDB retrieval index: {error}"))
            })
            .await?
            .clone();
        Ok(Self { connection })
    }

    pub async fn open_at(path: &Path) -> Result<Self, String> {
        let uri = path
            .to_str()
            .ok_or_else(|| "Vector index path is not valid UTF-8".to_owned())?;
        let connection = connect(uri)
            .manifest_enabled(false)
            .execute()
            .await
            .map_err(|error| format!("Failed to open LanceDB retrieval index: {error}"))?;
        Ok(Self { connection })
    }

    pub fn retrieval_dir(paths: &dyn AppPaths) -> Result<PathBuf, String> {
        paths
            .app_data_dir()
            .map(|dir| dir.join("knowledge-retrieval.lance"))
            .map_err(|error| format!("Failed to resolve app data directory: {error}"))
    }

    pub async fn open_knowledge_table(&self) -> Result<KnowledgeVectorTable, String> {
        self.connection
            .open_table(TABLE_KNOWLEDGE_CHUNKS)
            .execute()
            .await
            .map(|table| KnowledgeVectorTable { table })
            .map_err(|error| format!("Knowledge retrieval index is not initialized: {error}"))
    }

    /// Opens the knowledge table if it exists; returns `Ok(None)` when the retrieval index has
    /// never been created (fresh install / empty workspace). Any other error is propagated.
    pub async fn open_knowledge_table_if_exists(
        &self,
    ) -> Result<Option<KnowledgeVectorTable>, String> {
        let names = self
            .connection
            .table_names()
            .execute()
            .await
            .map_err(|error| format!("Failed to inspect LanceDB retrieval tables: {error}"))?;
        if !names.iter().any(|name| name == TABLE_KNOWLEDGE_CHUNKS) {
            return Ok(None);
        }
        self.connection
            .open_table(TABLE_KNOWLEDGE_CHUNKS)
            .execute()
            .await
            .map(|table| Some(KnowledgeVectorTable { table }))
            .map_err(|error| format!("Failed to open LanceDB knowledge index: {error}"))
    }

    pub async fn upsert_chunks(
        &self,
        records: &[IndexedKnowledgeChunk],
        dimensions: i32,
    ) -> Result<(), String> {
        let batch = records_to_batch(records, dimensions)?;
        let existing = self
            .connection
            .table_names()
            .execute()
            .await
            .map_err(|error| format!("Failed to inspect LanceDB retrieval tables: {error}"))?;
        if existing.iter().any(|name| name == TABLE_KNOWLEDGE_CHUNKS) {
            let table = self
                .connection
                .open_table(TABLE_KNOWLEDGE_CHUNKS)
                .execute()
                .await
                .map_err(|error| format!("Failed to open LanceDB knowledge index: {error}"))?;
            let schema = batch.schema();
            let data = RecordBatchIterator::new(vec![Ok(batch)], schema);
            let mut upsert = table.merge_insert(&["generation_id", "chunk_id"]);
            upsert
                .when_matched_update_all(None)
                .when_not_matched_insert_all();
            upsert.execute(Box::new(data)).await.map_err(|error| {
                format!("Failed to upsert LanceDB knowledge index rows: {error}")
            })?;
        } else {
            self.connection
                .create_table(TABLE_KNOWLEDGE_CHUNKS, batch)
                .execute()
                .await
                .map_err(|error| format!("Failed to create LanceDB knowledge table: {error}"))?;
        }
        Ok(())
    }
}

impl KnowledgeVectorTable {
    pub async fn vector_search(
        &self,
        query: &[f32],
        filter: String,
        limit: usize,
    ) -> Result<Vec<Value>, String> {
        let batches = self
            .table
            .vector_search(query.to_vec())
            .map_err(|error| format!("Failed to prepare LanceDB vector search: {error}"))?
            .column(VECTOR_COLUMN)
            .only_if(filter)
            .select(Select::columns(&[
                "space_id",
                "chunk_id",
                "node_id",
                "node_kind",
                "node_title",
                "chunk_kind",
                "source_revision",
                "locator",
                "text",
                "metadata",
                "_distance",
            ]))
            .limit(limit)
            .execute()
            .await
            .map_err(|error| format!("Failed to execute LanceDB vector search: {error}"))?
            .try_collect::<Vec<RecordBatch>>()
            .await
            .map_err(|error| format!("Failed to read LanceDB vector search results: {error}"))?;
        project_search_matches(&batches)
    }

    pub async fn load_source_vectors(
        &self,
        filter: String,
        limit: usize,
        revision_by_chunk_id: &HashMap<String, String>,
    ) -> Result<Vec<Vec<f32>>, String> {
        let batches = self
            .table
            .query()
            .select(Select::columns(&["chunk_id", "source_revision", "vector"]))
            .only_if(filter)
            .limit(limit)
            .execute()
            .await
            .map_err(|error| format!("Failed to read source embeddings: {error}"))?
            .try_collect::<Vec<RecordBatch>>()
            .await
            .map_err(|error| format!("Failed to collect source embeddings: {error}"))?;
        extract_source_vectors(&batches, revision_by_chunk_id)
    }

    pub async fn delete_where(&self, predicate: &str, error_context: &str) -> Result<(), String> {
        self.table
            .delete(predicate)
            .await
            .map(|_| ())
            .map_err(|error| format!("{error_context}: {error}"))
    }

    pub async fn compact(&self, mode: CompactionMode) -> Result<(), String> {
        let options = match mode {
            CompactionMode::MaterializeAllDeletions => CompactionOptions {
                materialize_deletions_threshold: 0.0,
                ..Default::default()
            },
            CompactionMode::Incremental => CompactionOptions::default(),
        };
        self.table
            .optimize(OptimizeAction::Compact {
                options,
                remap_options: None,
            })
            .await
            .map(|_| ())
            .map_err(|error| format!("Failed to compact LanceDB knowledge table: {error}"))
    }

    pub async fn prune_history(&self) -> Result<(), String> {
        self.table
            .optimize(OptimizeAction::Prune {
                older_than: None,
                delete_unverified: Some(false),
                error_if_tagged_old_versions: Some(true),
            })
            .await
            .map(|_| ())
            .map_err(|error| format!("Failed to prune LanceDB knowledge history: {error}"))
    }

    pub async fn ensure_indices(&self, vector_index_min_rows: usize) {
        let Ok(rows) = self.table.count_rows(None).await else {
            return;
        };
        if rows == 0 {
            return;
        }
        let Ok(indices) = self.table.list_indices().await else {
            return;
        };
        let has_space_index = indices
            .iter()
            .any(|index| index.columns.iter().any(|column| column == "space_id"));
        if !has_space_index {
            if let Err(error) = self
                .table
                .create_index(&["space_id"], Index::BTree(Default::default()))
                .execute()
                .await
            {
                log::warn!("Failed to build LanceDB space_id BTree index: {error}");
            }
        }
        let has_vector_index = indices
            .iter()
            .any(|index| index.columns.iter().any(|column| column == "vector"));
        if !has_vector_index && rows >= vector_index_min_rows {
            if let Err(error) = self
                .table
                .create_index(&["vector"], Index::Auto)
                .execute()
                .await
            {
                log::warn!("Failed to build LanceDB vector index: {error}");
            }
        }
    }

    pub async fn count_rows(&self) -> Result<usize, String> {
        self.table
            .count_rows(None)
            .await
            .map_err(|error| format!("Failed to count LanceDB rows: {error}"))
    }
}
