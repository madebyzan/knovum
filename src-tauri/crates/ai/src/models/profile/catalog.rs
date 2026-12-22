use std::{collections::BTreeMap, path::Path, sync::Arc, sync::LazyLock, time::Duration};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::Mutex;

use super::ModelProfile;
use crate::{registry, AiRuntime};

const SOURCE: &str = "https://models.dev/api.json";
const CACHE_FILE: &str = "model-profiles.json";
const FRESH_FOR_MILLIS: i64 = 24 * 60 * 60 * 1000;
const RETRY_AFTER_MILLIS: i64 = 10 * 60 * 1000;
const MAX_SOURCE_BYTES: usize = 64 * 1024 * 1024;

/// Published limits by models.dev provider id, then by the provider's own model identifier.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Catalog {
    fetched_at: i64,
    providers: BTreeMap<String, BTreeMap<String, ModelProfile>>,
}

impl Catalog {
    pub(super) fn parse(source: &[u8], fetched_at: i64) -> Result<Self, String> {
        let provider_entries: BTreeMap<String, Value> =
            serde_json::from_slice(source).map_err(|error| error.to_string())?;
        let providers = provider_entries
            .into_iter()
            .filter_map(|(provider, entry)| {
                let models = entry
                    .get("models")?
                    .as_object()?
                    .iter()
                    .filter_map(|(id, model)| Some((id.clone(), published(model.get("limit")?)?)))
                    .collect::<BTreeMap<_, _>>();
                (!models.is_empty()).then_some((provider, models))
            })
            .collect::<BTreeMap<_, _>>();
        if providers.is_empty() {
            return Err("models.dev catalog publishes no model limits".into());
        }
        Ok(Self {
            fetched_at,
            providers,
        })
    }

    pub(super) fn profile(&self, provider: &str, model: &str) -> ModelProfile {
        if registry::is_local(provider) {
            return ModelProfile::default();
        }
        let exact_key = if provider == "gemini" {
            "google"
        } else {
            provider
        };
        if let Some(provider_models) = self.providers.get(exact_key) {
            return provider_models.get(model).copied().unwrap_or_default();
        }
        self.providers
            .values()
            .filter_map(|models| models.get(model))
            .copied()
            .reduce(|left, right| ModelProfile {
                max_input_tokens: smallest(left.max_input_tokens, right.max_input_tokens),
                max_output_tokens: smallest(left.max_output_tokens, right.max_output_tokens),
            })
            .unwrap_or_default()
    }

    fn fresh(&self, now: i64) -> bool {
        now.saturating_sub(self.fetched_at) < FRESH_FOR_MILLIS
    }
}

/// models.dev writes `0` for a limit it does not know.
fn published(limit: &Value) -> Option<ModelProfile> {
    let tokens = |key: &str| {
        limit
            .get(key)
            .and_then(Value::as_u64)
            .filter(|tokens| *tokens > 0)
            .and_then(|tokens| u32::try_from(tokens).ok())
    };
    Some(ModelProfile {
        max_input_tokens: Some(tokens("input").or_else(|| tokens("context"))?),
        max_output_tokens: tokens("output"),
    })
}

fn smallest(left: Option<u32>, right: Option<u32>) -> Option<u32> {
    match (left, right) {
        (Some(left), Some(right)) => Some(left.min(right)),
        (known, None) | (None, known) => known,
    }
}

struct Loaded {
    catalog: Option<Arc<Catalog>>,
    next_attempt: i64,
    refreshing: bool,
}

static LOADED: Mutex<Loaded> = Mutex::const_new(Loaded {
    catalog: None,
    next_attempt: 0,
    refreshing: false,
});

/// Serves the in-memory or disk-cached catalog immediately (stale-while-revalidate) and refreshes
/// from `models.dev` in the background once a day, so chat sends never block on external network
/// latency.
pub(super) async fn current(app: &AiRuntime) -> Result<Arc<Catalog>, String> {
    let now = knovum_foundation::clock::unix_time_millis()?;
    let path = app.paths().app_cache_dir()?.join(CACHE_FILE);
    let mut loaded = LOADED.lock().await;
    if loaded.catalog.is_none() {
        loaded.catalog = read_cache(&path).await.map(Arc::new);
    }
    let is_fresh = loaded
        .catalog
        .as_ref()
        .is_some_and(|catalog| catalog.fresh(now));
    if !is_fresh && !loaded.refreshing && now >= loaded.next_attempt {
        loaded.refreshing = true;
        tokio::spawn(refresh_in_background(path));
    }
    loaded
        .catalog
        .clone()
        .ok_or_else(|| "models.dev catalog is warming in background".into())
}

async fn refresh_in_background(path: std::path::PathBuf) {
    let now = match knovum_foundation::clock::unix_time_millis() {
        Ok(value) => value,
        Err(_) => {
            LOADED.lock().await.refreshing = false;
            return;
        }
    };
    let outcome = fetch(now).await;
    match outcome {
        Ok(catalog) => {
            if let Err(error) = write_cache(&path, &catalog).await {
                log::warn!("Model limits catalog cache was not written: {error}");
            }
            let mut loaded = LOADED.lock().await;
            loaded.catalog = Some(Arc::new(catalog));
            loaded.refreshing = false;
        }
        Err(error) => {
            log::warn!("models.dev catalog refresh failed: {error}");
            let mut loaded = LOADED.lock().await;
            loaded.next_attempt = now + RETRY_AFTER_MILLIS;
            loaded.refreshing = false;
        }
    }
}

fn client() -> &'static reqwest::Client {
    static CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
        knovum_outbound_http::client::client_builder()
            .timeout(Duration::from_secs(20))
            .build()
            .expect("the static model catalog HTTP client configuration must be valid")
    });
    &CLIENT
}

async fn fetch(now: i64) -> Result<Catalog, String> {
    let response = client()
        .get(SOURCE)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|error| error.without_url().to_string())?;
    if response
        .content_length()
        .is_some_and(|length| length > MAX_SOURCE_BYTES as u64)
    {
        return Err("models.dev catalog exceeds the size limit".into());
    }
    let source = response
        .bytes()
        .await
        .map_err(|error| error.without_url().to_string())?;
    if source.len() > MAX_SOURCE_BYTES {
        return Err("models.dev catalog exceeds the size limit".into());
    }
    Catalog::parse(&source, now)
}

async fn read_cache(path: &Path) -> Option<Catalog> {
    let cached = tokio::fs::read(path).await.ok()?;
    serde_json::from_slice(&cached).ok()
}

async fn write_cache(path: &Path, catalog: &Catalog) -> Result<(), String> {
    let encoded = serde_json::to_vec(catalog).map_err(|error| error.to_string())?;
    if let Some(directory) = path.parent() {
        tokio::fs::create_dir_all(directory)
            .await
            .map_err(|error| error.to_string())?;
    }
    let part = path.with_extension("json.part");
    tokio::fs::write(&part, encoded)
        .await
        .map_err(|error| error.to_string())?;
    tokio::fs::rename(&part, path)
        .await
        .map_err(|error| error.to_string())
}
