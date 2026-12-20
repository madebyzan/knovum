use std::{
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
};

use sqlx::{sqlite::SqliteConnectOptions, Connection, SqliteConnection};

use super::{
    contracts::{Journal, JournalPhase, PublicationTarget},
    database,
    journal::{self, ReconcileOutcome},
    paths::AppPaths,
    settings, staging,
};

struct Fixture {
    root: PathBuf,
    paths: AppPaths,
}

impl Fixture {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("knovum-backup-test-{}", uuid::Uuid::new_v4()));
        let config = root.join("config");
        let data = root.join("data");
        let maintenance = config.join("maintenance");
        fs::create_dir_all(&maintenance).expect("maintenance directory");
        fs::create_dir_all(&data).expect("data directory");
        Self {
            root,
            paths: AppPaths {
                config,
                data,
                maintenance,
            },
        }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

#[test]
fn prepared_journal_restores_the_original_file() {
    let fixture = Fixture::new();
    let token = uuid::Uuid::new_v4();
    let live = fixture.paths.data.join("settings.json");
    let rollback = rollback(&live, token);
    fs::write(&live, b"replacement").expect("replacement data");
    fs::write(&rollback, b"original").expect("rollback data");
    let journal = journal_with(&fixture.paths, token, JournalPhase::Prepared, &live);
    journal::write(&fixture.paths, &journal).expect("prepared journal");

    assert!(matches!(
        journal::reconcile(&fixture.paths),
        Ok(ReconcileOutcome::None)
    ));
    assert_eq!(fs::read(&live).expect("restored data"), b"original");
    assert!(!rollback.exists());
}

#[test]
fn committed_cleanup_is_idempotent_and_keeps_published_files() {
    let fixture = Fixture::new();
    let token = uuid::Uuid::new_v4();
    let live = fixture.paths.data.join("settings.json");
    let rollback = rollback(&live, token);
    fs::write(&live, b"published").expect("published data");
    fs::write(&rollback, b"original").expect("rollback data");
    let journal = journal_with(&fixture.paths, token, JournalPhase::Committed, &live);
    journal::write(&fixture.paths, &journal).expect("committed journal");

    assert!(matches!(
        journal::reconcile(&fixture.paths),
        Ok(ReconcileOutcome::RecoveredCommit {
            cleanup_warning: None
        })
    ));
    assert_eq!(fs::read(&live).expect("published data"), b"published");
    assert!(matches!(
        journal::reconcile(&fixture.paths),
        Ok(ReconcileOutcome::None)
    ));
}

#[test]
fn invalid_journal_target_is_rejected_without_touching_live_files() {
    let fixture = Fixture::new();
    let outside = fixture.root.join("outside.txt");
    fs::write(&outside, b"keep").expect("outside data");
    let journal = Journal {
        phase: JournalPhase::Prepared,
        entries: vec![PublicationTarget {
            live: outside.clone(),
            staged: None,
            rollback: rollback(&outside, uuid::Uuid::new_v4()),
            had_original: true,
            present: false,
        }],
    };
    journal::write(&fixture.paths, &journal).expect("invalid journal persisted");

    assert!(journal::reconcile(&fixture.paths).is_err());
    assert_eq!(fs::read(outside).expect("outside data preserved"), b"keep");
}

#[test]
fn settings_validation_rejects_unknown_preferences() {
    let fixture = Fixture::new();
    let path = fixture.paths.data.join("settings.json");
    fs::write(&path, preferences_with_unknown_field()).expect("settings file");
    assert!(settings::validate(&path).is_err());
}

#[test]
fn settings_validation_accepts_object_storage_shortcuts_and_default_voice() {
    let fixture = Fixture::new();
    let path = fixture.paths.data.join("settings.json");
    let valid = serde_json::json!({
        "storage.objectStorage": {
            "schemaVersion": 1,
            "value": {
                "endpoint": "https://s3.example.com",
                "region": "us-east-1",
                "bucket": "knovum-media",
                "publicBaseUrl": "https://cdn.example.com"
            }
        },
        "shortcuts": {
            "schemaVersion": 1,
            "value": {
                "custom": {
                    "dictation": "Mod+Shift+D"
                }
            }
        },
        "speech.defaultVoiceProfileId": {
            "schemaVersion": 1,
            "value": "voice-profile-1"
        }
    });
    fs::write(&path, serde_json::to_vec(&valid).expect("serialize")).expect("settings file");
    settings::validate(&path).expect("all active settings keys validate");

    let null_voice = serde_json::json!({
        "speech.defaultVoiceProfileId": {
            "schemaVersion": 1,
            "value": null
        }
    });
    fs::write(&path, serde_json::to_vec(&null_voice).expect("serialize")).expect("settings file");
    settings::validate(&path).expect("null default voice validates");

    let bad_object_storage = serde_json::json!({
        "storage.objectStorage": {
            "schemaVersion": 1,
            "value": {
                "endpoint": "http://insecure.example.com",
                "region": "us-east-1",
                "bucket": "knovum-media",
                "publicBaseUrl": null
            }
        }
    });
    fs::write(
        &path,
        serde_json::to_vec(&bad_object_storage).expect("serialize"),
    )
    .expect("settings file");
    assert!(settings::validate(&path).is_err());

    let bad_shortcuts = serde_json::json!({
        "shortcuts": {
            "schemaVersion": 1,
            "value": {
                "custom": { "dictation": 123 }
            }
        }
    });
    fs::write(
        &path,
        serde_json::to_vec(&bad_shortcuts).expect("serialize"),
    )
    .expect("settings file");
    assert!(settings::validate(&path).is_err());

    let bad_voice = serde_json::json!({
        "speech.defaultVoiceProfileId": {
            "schemaVersion": 1,
            "value": 42
        }
    });
    fs::write(&path, serde_json::to_vec(&bad_voice).expect("serialize")).expect("settings file");
    assert!(settings::validate(&path).is_err());

    let legacy_backup = serde_json::json!({
        "preferences": {
            "schemaVersion": 1,
            "value": {
                "theme": "system",
                "density": "compact",
                "textSize": "default",
                "locale": "system",
                "backgroundTaskNotifications": true,
                "workbench": {
                    "sidebarVisible": true,
                    "sidebarWidth": 224,
                    "rightSidebarVisible": false,
                    "rightSidebarWidth": 380
                }
            }
        },
        "creation.library": {
            "schemaVersion": 1,
            "value": {}
        }
    });
    fs::write(
        &path,
        serde_json::to_vec(&legacy_backup).expect("serialize"),
    )
    .expect("settings file");
    settings::validate(&path).expect("v0.6.1 backup settings remain restorable");
}

/// A snapshot is produced by `VACUUM INTO`, which may renumber the rowids the search indexes are
/// addressed by. The copy therefore has to carry a rebuilt index, and a copy whose index no longer
/// answers for its own rows must not pass validation on the way back in.
#[tokio::test]
async fn a_database_snapshot_carries_a_search_index_that_answers_for_its_rows() {
    let fixture = Fixture::new();
    let live = fixture.paths.config.join("spaces.db");
    let snapshot = fixture.paths.maintenance.join("spaces.db");
    let mut connection = SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(&live)
            .create_if_missing(true),
    )
    .await
    .expect("live database");
    database::migrator("spaces.db")
        .run(&mut connection)
        .await
        .expect("baseline");
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&mut connection)
    .await
    .expect("space");
    for index in 0..40 {
        sqlx::query("INSERT INTO spaces_structure_nodes(id,space_id,kind,node_id,parent_id,order_index,title,locked) VALUES($1,'s','section',NULL,NULL,$2,$3,0)")
            .bind(format!("c{index}")).bind(index).bind(format!("Chapter {index}"))
            .execute(&mut connection).await.expect("container");
    }
    sqlx::query("DELETE FROM spaces_structure_nodes WHERE id IN ('c3','c9')")
        .execute(&mut connection)
        .await
        .expect("churn so the rowids are sparse");
    connection.close().await.expect("close live database");

    database::snapshot("spaces.db", &live, &snapshot)
        .await
        .expect("snapshot");
    database::validate("spaces.db", &snapshot)
        .await
        .expect("a fresh snapshot validates");

    let mut copy = SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(&snapshot))
        .await
        .expect("snapshot database");
    let found: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spaces_structure_title_fts \
         WHERE spaces_structure_title_fts MATCH 'Chapter'",
    )
    .fetch_one(&mut copy)
    .await
    .expect("search the copy");
    assert_eq!(found, 38);
    sqlx::query("DELETE FROM spaces_structure_title_fts WHERE rowid=(SELECT rowid FROM spaces_structure_nodes LIMIT 1)")
        .execute(&mut copy).await.expect("break the index");
    copy.close().await.expect("close the copy");

    assert!(database::validate("spaces.db", &snapshot).await.is_err());
}

/// A release restores what an earlier one backed up. That backup names a leading part of this
/// build's migrations, and restore brings the staged copy forward before validating it exactly as
/// it validates a database this release wrote.
#[tokio::test]
async fn a_backup_from_an_earlier_release_is_brought_forward_on_restore() {
    let fixture = Fixture::new();
    let staged = fixture.paths.maintenance.join("spaces.db");
    let mut connection = SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(&staged)
            .create_if_missing(true),
    )
    .await
    .expect("staged database");
    database::migrator("spaces.db")
        .run_to(1, &mut connection)
        .await
        .expect("the 0.0.1 schema");
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','Kept',1,1)",
    )
    .execute(&mut connection)
    .await
    .expect("space");
    connection.close().await.expect("close staged database");
    let mut baselines = database::baselines();
    baselines.insert(
        "spaces.db".into(),
        database::fingerprint(&database::migrator("spaces.db").migrations[..1]),
    );
    assert!(database::restorable(&baselines));
    assert!(database::validate("spaces.db", &staged).await.is_err());

    database::upgrade("spaces.db", &staged)
        .await
        .expect("brought forward");

    database::validate("spaces.db", &staged)
        .await
        .expect("validates as this release's own");
    let mut restored =
        SqliteConnection::connect_with(&SqliteConnectOptions::new().filename(&staged))
            .await
            .expect("restored database");
    let title: String = sqlx::query_scalar("SELECT title FROM spaces WHERE id='s'")
        .fetch_one(&mut restored)
        .await
        .expect("space survives the upgrade");
    assert_eq!(title, "Kept");
    restored.close().await.expect("close restored database");
}

/// A newer release's database, or a backup missing one, is not something this release can bring
/// forward, so it is refused before anything is extracted.
#[test]
fn only_this_or_an_earlier_release_is_restorable() {
    assert!(database::restorable(&database::baselines()));
    let mut newer = database::baselines();
    newer.insert("spaces.db".into(), "0".repeat(64));
    assert!(!database::restorable(&newer));
    let mut incomplete = database::baselines();
    incomplete.remove("ai-usage.db");
    assert!(!database::restorable(&incomplete));
}

#[test]
fn active_space_package_job_blocks_backup_admission() {
    let lease = crate::spaces::package::control::tests::begin_test_job(
        "00000000-0000-4000-8000-000000000001",
    )
    .expect("package job");
    assert!(crate::spaces::backup::reserve_maintenance().is_err());
    drop(lease);
    let admission = crate::spaces::backup::reserve_maintenance().expect("idle engines reserved");
    assert!(crate::spaces::package::control::tests::begin_test_job(
        "00000000-0000-4000-8000-000000000002"
    )
    .is_err());
    drop(admission);
    let _lease = crate::spaces::package::control::tests::begin_test_job(
        "00000000-0000-4000-8000-000000000002",
    )
    .expect("failed scheduling reopens package admission");
}

#[test]
fn interrupted_owned_stages_are_reclaimed() {
    let fixture = Fixture::new();
    let token = uuid::Uuid::new_v4();
    let stages = [
        fixture
            .paths
            .maintenance
            .join(format!(".backup-stage-{token}")),
        fixture
            .paths
            .config
            .join(format!(".restore-stage-{token}-config")),
        fixture
            .paths
            .data
            .join(format!(".restore-stage-{token}-data")),
    ];
    for stage in &stages {
        fs::create_dir(stage).expect("owned stage");
        fs::write(stage.join("partial"), b"data").expect("staged data");
    }
    assert!(staging::has_owned(&fixture.paths));
    staging::cleanup_abandoned(&fixture.paths).expect("cleanup owned stages");
    assert!(stages.iter().all(|stage| !stage.exists()));
}

#[test]
fn unowned_stage_like_directory_is_preserved() {
    let fixture = Fixture::new();
    let unowned = fixture.paths.maintenance.join(".backup-stage-not-a-uuid");
    fs::create_dir(&unowned).expect("unowned directory");
    staging::cleanup_abandoned(&fixture.paths).expect("ignore unowned directory");
    assert!(unowned.is_dir());
}

#[cfg(unix)]
#[test]
fn owned_stage_symlink_is_rejected_without_touching_target() {
    use std::os::unix::fs::symlink;

    let fixture = Fixture::new();
    let target = fixture.root.join("symlink-target");
    fs::create_dir(&target).expect("symlink target");
    fs::write(target.join("keep"), b"data").expect("target data");
    let stage = fixture
        .paths
        .maintenance
        .join(format!(".backup-stage-{}", uuid::Uuid::new_v4()));
    symlink(&target, &stage).expect("owned stage symlink");

    assert!(staging::cleanup_abandoned(&fixture.paths).is_err());
    assert_eq!(
        fs::read(target.join("keep")).expect("target preserved"),
        b"data"
    );
}

fn journal_with(
    paths: &AppPaths,
    token: uuid::Uuid,
    phase: JournalPhase,
    changed: &Path,
) -> Journal {
    let mut live = Vec::new();
    for (name, _) in database::DATABASES {
        let database = paths.config.join(name);
        live.extend([
            database.clone(),
            append(&database, "-wal"),
            append(&database, "-shm"),
        ]);
    }
    for excluded_db in ["secrets.db", "local_gateway.db"] {
        let excluded = paths.config.join(excluded_db);
        live.extend([
            excluded.clone(),
            append(&excluded, "-wal"),
            append(&excluded, "-shm"),
        ]);
    }
    let checkpoints = paths.data.join("agent-runtime/checkpoints.sqlite");
    live.extend([
        paths.data.join("settings.json"),
        paths.data.join("spaces/assets"),
        paths.data.join("agent-extensions"),
        paths.data.join("knowledge-retrieval.lance"),
        checkpoints.clone(),
        append(&checkpoints, "-wal"),
        append(&checkpoints, "-shm"),
    ]);
    Journal {
        phase,
        entries: live
            .into_iter()
            .map(|path| PublicationTarget {
                had_original: path == changed,
                rollback: rollback(&path, token),
                live: path,
                staged: None,
                present: false,
            })
            .collect(),
    }
}

fn rollback(path: &Path, token: uuid::Uuid) -> PathBuf {
    append(path, &format!(".knovum-rollback-{token}"))
}

fn append(path: &Path, suffix: &str) -> PathBuf {
    let mut value: OsString = path.as_os_str().into();
    value.push(suffix);
    value.into()
}

fn preferences_with_unknown_field() -> &'static [u8] {
    br#"{"preferences":{"schemaVersion":1,"value":{"theme":"system","density":"compact","textSize":"default","locale":"system","backgroundTaskNotifications":true,"workbench":{"sidebarVisible":true,"sidebarWidth":224,"rightSidebarVisible":false,"rightSidebarWidth":380},"unknown":true}}}"#
}

#[tokio::test]
async fn restore_clears_local_gateway_database_and_sidecars_alongside_secrets() {
    let fixture = Fixture::new();
    for file in [
        "secrets.db",
        "secrets.db-wal",
        "secrets.db-shm",
        "local_gateway.db",
        "local_gateway.db-wal",
        "local_gateway.db-shm",
    ] {
        fs::write(fixture.paths.config.join(file), b"live-token-state").unwrap();
    }
    let token = uuid::Uuid::new_v4();
    let config_stage = fixture
        .paths
        .config
        .join(format!(".restore-stage-{token}-config"));
    let data_stage = fixture
        .paths
        .data
        .join(format!(".restore-stage-{token}-data"));
    fs::create_dir_all(&config_stage).unwrap();
    fs::create_dir_all(&data_stage).unwrap();
    let manifest = super::contracts::Manifest {
        schema_version: super::contracts::ARCHIVE_SCHEMA,
        application_id: super::contracts::APPLICATION_ID.into(),
        source_config_root: fixture.paths.config.to_string_lossy().into_owned(),
        source_data_root: fixture.paths.data.to_string_lossy().into_owned(),
        baselines: database::baselines(),
        roots: std::collections::BTreeMap::from([
            ("data/config/spaces.db".into(), false),
            ("data/config/extensions.db".into(), false),
            ("data/config/ai-usage.db".into(), false),
            ("data/store/settings.json".into(), false),
            ("data/assets/spaces".into(), false),
            ("data/assets/extensions".into(), false),
        ]),
        files: Vec::new(),
    };
    super::publish::publish(&fixture.paths, &manifest, &config_stage, &data_stage)
        .await
        .expect("restore publish");
    for file in [
        "secrets.db",
        "secrets.db-wal",
        "secrets.db-shm",
        "local_gateway.db",
        "local_gateway.db-wal",
        "local_gateway.db-shm",
    ] {
        assert!(
            !fixture.paths.config.join(file).exists(),
            "{file} must be cleared during backup restore"
        );
    }
}
