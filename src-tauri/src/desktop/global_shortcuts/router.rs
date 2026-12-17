use std::collections::BTreeMap;
use std::sync::{PoisonError, RwLock};

use tauri::{AppHandle, Runtime};

use super::contracts::{GlobalShortcutAction, GlobalShortcutStatus};

#[cfg(knovum_supported_desktop)]
use std::str::FromStr;
#[cfg(knovum_supported_desktop)]
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

struct BindingSlot {
    status: GlobalShortcutStatus,
    #[cfg(knovum_supported_desktop)]
    parsed: Option<Shortcut>,
}

pub(crate) struct GlobalShortcutRouter {
    slots: RwLock<BTreeMap<GlobalShortcutAction, BindingSlot>>,
}

impl GlobalShortcutRouter {
    pub(crate) fn new() -> Self {
        let mut slots = BTreeMap::new();
        for action in GlobalShortcutAction::ALL {
            slots.insert(
                action,
                BindingSlot {
                    status: GlobalShortcutStatus {
                        action,
                        shortcut: action.default_shortcut().to_string(),
                        registered: false,
                        error: None,
                    },
                    #[cfg(knovum_supported_desktop)]
                    parsed: None,
                },
            );
        }
        Self {
            slots: RwLock::new(slots),
        }
    }

    pub(crate) fn list_statuses(&self) -> Vec<GlobalShortcutStatus> {
        let guard = self.slots.read().unwrap_or_else(PoisonError::into_inner);
        GlobalShortcutAction::ALL
            .into_iter()
            .filter_map(|action| guard.get(&action).map(|slot| slot.status.clone()))
            .collect()
    }

    pub(crate) fn shortcut_for(&self, action: GlobalShortcutAction) -> String {
        let guard = self.slots.read().unwrap_or_else(PoisonError::into_inner);
        guard
            .get(&action)
            .map(|slot| slot.status.shortcut.clone())
            .unwrap_or_else(|| action.default_shortcut().to_string())
    }

    #[cfg(knovum_supported_desktop)]
    pub(crate) fn action_for_shortcut(&self, shortcut: &Shortcut) -> Option<GlobalShortcutAction> {
        let guard = self.slots.read().unwrap_or_else(PoisonError::into_inner);
        guard.iter().find_map(|(&action, slot)| {
            (slot.status.registered && slot.parsed.as_ref() == Some(shortcut)).then_some(action)
        })
    }

    #[cfg(knovum_supported_desktop)]
    pub(crate) fn register_shortcut<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        action: GlobalShortcutAction,
        shortcut: &str,
    ) -> GlobalShortcutStatus {
        let trimmed = shortcut.trim();
        let parsed = match Shortcut::from_str(trimmed) {
            Ok(value) => value,
            Err(error) => {
                return GlobalShortcutStatus {
                    action,
                    shortcut: trimmed.to_string(),
                    registered: false,
                    error: Some(format!("Invalid shortcut: {error}")),
                };
            }
        };

        let mut guard = self.slots.write().unwrap_or_else(PoisonError::into_inner);
        let conflict = guard.iter().any(|(&other, slot)| {
            other != action && slot.status.registered && slot.parsed.as_ref() == Some(&parsed)
        });
        if conflict {
            return GlobalShortcutStatus {
                action,
                shortcut: trimmed.to_string(),
                registered: false,
                error: Some("Shortcut is already assigned to another global action".into()),
            };
        }

        let previous = guard.get(&action).and_then(|existing| {
            if existing.status.registered {
                existing
                    .parsed
                    .map(|prev_parsed| (existing.status.shortcut.clone(), prev_parsed))
            } else {
                None
            }
        });

        // Short-circuit when re-registering the exact same already-active shortcut.
        if let Some((_, prev_parsed)) = &previous {
            if *prev_parsed == parsed {
                return guard[&action].status.clone();
            }
        }

        let global = app.global_shortcut();
        if let Some((_, prev_parsed)) = &previous {
            let _ = global.unregister(*prev_parsed);
        }

        match global.register(parsed) {
            Ok(()) => {
                log::info!("Registered global shortcut '{trimmed}' for {action:?}");
                let status = GlobalShortcutStatus {
                    action,
                    shortcut: trimmed.to_string(),
                    registered: true,
                    error: None,
                };
                guard.insert(
                    action,
                    BindingSlot {
                        status: status.clone(),
                        parsed: Some(parsed),
                    },
                );
                status
            }
            Err(error) => {
                log::warn!(
                    "Global shortcut '{trimmed}' for {action:?} could not be registered: {error}"
                );
                // Roll back to the previously working shortcut so the user is never left unbound.
                if let Some((prev_shortcut, prev_parsed)) = previous {
                    if global.register(prev_parsed).is_ok() {
                        log::info!(
                            "Restored previous global shortcut '{prev_shortcut}' for {action:?}"
                        );
                    } else {
                        guard.insert(
                            action,
                            BindingSlot {
                                status: GlobalShortcutStatus {
                                    action,
                                    shortcut: prev_shortcut,
                                    registered: false,
                                    error: Some(error.to_string()),
                                },
                                parsed: None,
                            },
                        );
                    }
                } else {
                    guard.insert(
                        action,
                        BindingSlot {
                            status: GlobalShortcutStatus {
                                action,
                                shortcut: trimmed.to_string(),
                                registered: false,
                                error: Some(error.to_string()),
                            },
                            parsed: None,
                        },
                    );
                }
                GlobalShortcutStatus {
                    action,
                    shortcut: trimmed.to_string(),
                    registered: false,
                    error: Some(error.to_string()),
                }
            }
        }
    }

    #[cfg(not(knovum_supported_desktop))]
    pub(crate) fn register_shortcut<R: Runtime>(
        &self,
        _app: &AppHandle<R>,
        action: GlobalShortcutAction,
        shortcut: &str,
    ) -> GlobalShortcutStatus {
        let mut guard = self.slots.write().unwrap_or_else(PoisonError::into_inner);
        let status = GlobalShortcutStatus {
            action,
            shortcut: shortcut.trim().to_string(),
            registered: false,
            error: Some("Global shortcuts are not supported on this platform".into()),
        };
        guard.insert(
            action,
            BindingSlot {
                status: status.clone(),
            },
        );
        status
    }
}

#[cfg(test)]
#[path = "../tests/global_shortcuts.rs"]
mod tests;
