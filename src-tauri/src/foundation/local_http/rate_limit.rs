use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

const MAX_TRACKED_KEYS: usize = 512;

#[derive(Clone, Copy, Debug)]
pub(crate) struct RateLimitConfig {
    pub(crate) max_requests: u32,
    pub(crate) window: Duration,
}

#[derive(Clone, Debug)]
pub(crate) struct RateLimiter {
    config: RateLimitConfig,
    buckets: Arc<Mutex<HashMap<String, WindowState>>>,
}

#[derive(Debug)]
struct WindowState {
    window_start: Instant,
    count: u32,
}

impl RateLimiter {
    pub(crate) fn new(config: RateLimitConfig) -> Self {
        Self {
            config,
            buckets: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Consumes one request slot for `key`. Returns `Err(retry_after_secs)` when exceeded.
    pub(crate) fn check(&self, key: &str) -> Result<(), u64> {
        let now = Instant::now();
        let mut buckets = self
            .buckets
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if buckets.len() >= MAX_TRACKED_KEYS && !buckets.contains_key(key) {
            buckets.retain(|_, state| now.duration_since(state.window_start) < self.config.window);
            if buckets.len() >= MAX_TRACKED_KEYS {
                return Err(self.config.window.as_secs().max(1));
            }
        }
        let state = buckets.entry(key.to_owned()).or_insert(WindowState {
            window_start: now,
            count: 0,
        });
        let elapsed = now.duration_since(state.window_start);
        if elapsed >= self.config.window {
            state.window_start = now;
            state.count = 0;
        }
        if state.count >= self.config.max_requests {
            let remaining = self.config.window.saturating_sub(elapsed).as_secs().max(1);
            return Err(remaining);
        }
        state.count += 1;
        Ok(())
    }
}
