//! Each migration upgrades the schema the previous release shipped. A test here starts from that
//! schema, carries representative rows through the migration, and checks that the upgraded library
//! is the one a fresh install creates, with the rows it had.

use serde_json::{json, Value};
use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};

/// A library exactly as `version` left it.
async fn shipped(version: i64) -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("database");
    crate::spaces::db::migrator()
        .run_to(version, &pool)
        .await
        .expect("shipped schema");
    pool
}

async fn migrated() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("database");
    crate::spaces::db::migrate(&pool).await.expect("baseline");
    pool
}

async fn schema(pool: &SqlitePool) -> Vec<String> {
    sqlx::query_scalar("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
        .fetch_all(pool)
        .await
        .expect("schema")
}

/// 0.0.1 recorded the sessions of the removed Create with Agent dialog. Upgrading settles the Run
/// a crash left open — nothing can finish it any more — and keeps every Run, while the session
/// table leaves with the feature.
#[tokio::test]
async fn upgrading_0_0_1_settles_and_retires_agent_artifact_sessions() {
    let pool = shipped(1).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    for (run, state, completed_at) in [
        ("interrupted", "running", None),
        ("finished", "succeeded", Some(5_i64)),
        ("unrelated", "running", None),
    ] {
        sqlx::query(
            "INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind, \
             state,state_version,policy_snapshot,input_snapshot,budget,created_at,updated_at, \
             completed_at) \
             VALUES($1,'space','s','external_agent',$1,'external_agent',$2,1,'{}','{}','{}',1,1,$3)",
        )
        .bind(run)
        .bind(state)
        .bind(completed_at)
        .execute(&pool)
        .await
        .expect("run");
    }
    for (session, state) in [("interrupted", "running"), ("finished", "completed")] {
        sqlx::query(
            "INSERT INTO spaces_agent_artifact_sessions(id,run_id,space_id,runtime_kind,state, \
             created_at,updated_at) VALUES($1,$1,'s','codex',$2,1,1)",
        )
        .bind(session)
        .bind(state)
        .execute(&pool)
        .await
        .expect("session");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let runs: Vec<(String, String, i64, Option<i64>)> =
        sqlx::query_as("SELECT id,state,state_version,completed_at FROM spaces_runs ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("runs");
    let settled: Vec<_> = runs
        .iter()
        .map(|(id, state, version, completed_at)| {
            (
                id.as_str(),
                state.as_str(),
                *version,
                completed_at.is_some_and(|at| at > 1),
            )
        })
        .collect();
    assert_eq!(
        settled,
        [
            ("finished", "succeeded", 1, true),
            ("interrupted", "failed", 2, true),
            ("unrelated", "running", 1, false),
        ]
    );
}

/// 0.0.3 kept a picture of an attached image node in the message. A node attachment is a
/// reference drawn from the node itself now, so upgrading takes the picture out of every node
/// attachment, in place and in order, and leaves an uploaded file's — the only copy it has.
#[tokio::test]
async fn upgrading_0_0_3_draws_node_attachments_from_their_nodes() {
    let pool = shipped(2).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_conversations(id,space_id,title,created_at,updated_at) \
         VALUES('c','s','C',1,1)",
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }
    let sent = serde_json::json!({"parts": [], "citations": [], "attachments": [
        {"source": "node", "nodeId": "deck", "title": "Deck", "kind": "file", "thumbnail": null},
        {"source": "file", "title": "dog.png", "kind": "image", "thumbnail": "data:image/png;base64,AA"},
        {"source": "node", "nodeId": "dog", "title": "Dog", "kind": "image", "thumbnail": "data:image/png;base64,BB"},
    ]});
    let plain = serde_json::json!({"parts": [{"type": "text", "text": "hi"}], "citations": []});
    for (id, content) in [("sent", &sent), ("plain", &plain)] {
        sqlx::query(
            "INSERT INTO spaces_conversation_messages(id,conversation_id,branch_id,role,content, \
             created_at) VALUES($1,'c','c','user',$2,1)",
        )
        .bind(id)
        .bind(content.to_string())
        .execute(&pool)
        .await
        .expect("message");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let content = |id: &'static str| {
        let pool = pool.clone();
        async move {
            let text: String =
                sqlx::query_scalar("SELECT content FROM spaces_conversation_messages WHERE id=$1")
                    .bind(id)
                    .fetch_one(&pool)
                    .await
                    .expect("content");
            serde_json::from_str::<serde_json::Value>(&text).expect("json")
        }
    };
    assert_eq!(
        content("sent").await["attachments"],
        serde_json::json!([
            {"source": "node", "nodeId": "deck", "title": "Deck", "kind": "file"},
            {"source": "file", "title": "dog.png", "kind": "image", "thumbnail": "data:image/png;base64,AA"},
            {"source": "node", "nodeId": "dog", "title": "Dog", "kind": "image"},
        ])
    );
    assert_eq!(content("plain").await, plain);
}

/// 0.1.0 has no text recognition and stored every PDF picture as its macOS renderer drew it, upside
/// down and small. Upgrading admits the new job, keeps every job with the requests that hang off it,
/// and queues each live PDF to be parsed again, once; Office documents, whose pictures were never
/// rendered, keep theirs.
#[tokio::test]
async fn upgrading_0_1_0_admits_text_recognition_and_rerenders_pdf_pictures() {
    let pool = shipped(3).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    let file = |parser: &str| {
        serde_json::json!({"kind":"file","title":"Brief","sourceRevision":"r1",
            "documentCoverage":{"parser":parser,"resources":[]}})
    };
    for (id, deleted_at, data) in [
        ("pdf", None, file("pdf-inspector")),
        ("queued", None, file("pdf-inspector")),
        ("trashed", Some(5_i64), file("pdf-inspector")),
        ("deck", None, file("office-oxide")),
        (
            "talk",
            None,
            serde_json::json!({"kind":"audio","title":"Talk","sourceRevision":"a1"}),
        ),
    ] {
        sqlx::query(
            "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at,deleted_at) \
             VALUES($1,'s',$2,0,0,$3,1,1,$4)",
        )
        .bind(id)
        .bind(data["kind"].as_str().expect("kind"))
        .bind(data.to_string())
        .bind(deleted_at)
        .execute(&pool)
        .await
        .expect("node");
    }
    for statement in [
        "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,attempts,created_at,updated_at) \
         VALUES('waiting','s','queued','parse_document','pending','r1',0,1,1)",
        "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,attempts,created_at,updated_at) \
         VALUES('align','s','talk','align_media_transcript','pending','a1',0,1,1)",
        "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,attempts,created_at,updated_at) \
         VALUES('diarize','s','talk','diarize_media_transcript','pending','a1',0,1,1)",
        "INSERT INTO spaces_media_alignment_requests(job_id,model_spec_id,expected_transcript_revision,segment_ids) \
         VALUES('align','aligner',2,'[\"s1\"]')",
        "INSERT INTO spaces_media_diarization_requests(job_id,model_spec_id,expected_transcript_revision) \
         VALUES('diarize','diarizer',2)",
    ] {
        sqlx::query(statement).execute(&pool).await.expect("job");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let requests: (i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM spaces_media_alignment_requests WHERE job_id='align' \
           AND segment_ids='[\"s1\"]'), \
         (SELECT COUNT(*) FROM spaces_media_diarization_requests WHERE job_id='diarize')",
    )
    .fetch_one(&pool)
    .await
    .expect("requests");
    assert_eq!(
        requests,
        (1, 1),
        "the rebuilt job table keeps what hangs off it"
    );
    sqlx::query(
        "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,attempts,created_at,updated_at) \
         VALUES('read','s','pdf','recognize_text','pending','r1',0,2,2)",
    )
    .execute(&pool)
    .await
    .expect("text recognition is a job type");
    let covered: Vec<(String, bool)> = sqlx::query_as(
        "SELECT id, json_extract(data,'$.documentCoverage') IS NOT NULL FROM spaces_nodes \
         WHERE kind='file' ORDER BY id",
    )
    .fetch_all(&pool)
    .await
    .expect("nodes");
    assert_eq!(
        covered,
        [
            ("deck".to_owned(), true),
            ("pdf".to_owned(), false),
            ("queued".to_owned(), false),
            ("trashed".to_owned(), false),
        ]
    );
    let parses: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT node_id,status,source_revision FROM spaces_enrichment_jobs \
         WHERE job_type='parse_document' ORDER BY node_id",
    )
    .fetch_all(&pool)
    .await
    .expect("jobs");
    assert_eq!(
        parses,
        [
            ("pdf".to_owned(), "pending".to_owned(), "r1".to_owned()),
            ("queued".to_owned(), "pending".to_owned(), "r1".to_owned()),
        ]
    );
}

/// 0.3.2 reserved design_description on voice candidates for designed sources, while prompt-guided
/// cloning publishes its style guidance there on reference candidates too; the audition run of such
/// a clone failed the frozen CHECK at publication. Upgrading rebuilds the table around the relaxed
/// rule, keeps every stored candidate, and admits the prompt-guided shape.
#[tokio::test]
async fn upgrading_0_3_2_admits_prompt_guided_reference_voice_candidates() {
    let pool = shipped(4).await;
    for run in ["clone", "guided"] {
        sqlx::query(
            "INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind, \
             state,policy_snapshot,input_snapshot,budget,created_at,updated_at,completed_at) \
             VALUES($1,'application',NULL,'user',$1,'workflow','succeeded','{}', \
             '{\"workflow\":\"speech_voice_candidate_v1\"}','{}',1,1,1)",
        )
        .bind(run)
        .execute(&pool)
        .await
        .expect("run");
    }
    sqlx::query(
        "INSERT INTO spaces_voice_candidates( \
         id,run_id,source_kind,language,sample_text,reference_text,input_source_revision,input_byte_length, \
         reference_asset_path,reference_sha256,reference_byte_length,preview_asset_path,preview_sha256, \
         preview_sample_rate,preview_sample_count,model_spec_id,seed,synthesis_config,authorization, \
         status,created_at) \
         VALUES('clone','clone','reference','en','Sample',NULL,$1,32044,'/clone.wav',$2,32044, \
         '/clone-preview.wav',$3,48000,48000,'voxcpm2-2b-gguf-q8_0-v1',0,$4,$5,'ready',1)",
    )
    .bind(format!("sha256:{}", "a".repeat(64)))
    .bind("b".repeat(64))
    .bind("c".repeat(64))
    .bind(r#"{"speed":1.0,"sampleRate":48000,"seed":0}"#)
    .bind(r#"{"referenceTranscriptConfirmed":false}"#)
    .execute(&pool)
    .await
    .expect("stored candidate");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let carried: (i64, Option<String>) = sqlx::query_as(
        "SELECT COUNT(*), MAX(design_description) FROM spaces_voice_candidates WHERE id='clone'",
    )
    .fetch_one(&pool)
    .await
    .expect("carried candidate");
    assert_eq!(
        carried,
        (1, None),
        "the rebuilt table keeps stored candidates"
    );
    sqlx::query(
        "INSERT INTO spaces_voice_candidates( \
         id,run_id,source_kind,language,sample_text,design_description,reference_text, \
         input_source_revision,input_byte_length,reference_asset_path,reference_sha256,reference_byte_length, \
         preview_asset_path,preview_sha256,preview_sample_rate,preview_sample_count,model_spec_id,seed, \
         synthesis_config,authorization,status,created_at) \
         VALUES('guided','guided','reference','en','Sample','沉稳磁性的男声',NULL,$1,32044, \
         '/guided.wav',$2,32044,'/guided-preview.wav',$3,48000,48000,'voxcpm2-2b-gguf-q8_0-v1',0,$4,$5, \
         'ready',1)",
    )
    .bind(format!("sha256:{}", "d".repeat(64)))
    .bind("e".repeat(64))
    .bind("f".repeat(64))
    .bind(r#"{"speed":1.0,"sampleRate":48000,"seed":0}"#)
    .bind(r#"{"declared":true,"referenceTranscriptConfirmed":false}"#)
    .execute(&pool)
    .await
    .expect("prompt guidance is a reference candidate field");
}

/// 0.3.x accepted ten minutes of media for source separation, the most Spleeter held in memory.
/// HTDemucs streams its source, so upgrading rebuilds the table around a six-hour bound and keeps
/// every stored separation with the (since retired) model that made it.
#[tokio::test]
async fn upgrading_0_3_x_admits_six_hour_source_separations() {
    let pool = shipped(5).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('talk','s','video',0,0,'{\"kind\":\"video\",\"title\":\"Talk\"}',1,1)",
    ] {
        sqlx::query(statement).execute(&pool).await.expect("fixture");
    }
    for run in ["spleeter", "htdemucs"] {
        sqlx::query(
            "INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind, \
             state,policy_snapshot,input_snapshot,budget,created_at,updated_at,completed_at) \
             VALUES($1,'space','s','user',$1,'workflow','succeeded','{}', \
             '{\"workflow\":\"speech_source_separation_v1\"}','{}',1,1,1)",
        )
        .bind(run)
        .execute(&pool)
        .await
        .expect("run");
    }
    let separate = |id: &'static str, model: &'static str, duration_ms: i64| {
        let pool = pool.clone();
        async move {
            let samples = duration_ms * 441 / 10;
            sqlx::query(
                "INSERT INTO spaces_speech_source_separations( \
                 id,space_id,run_id,source_node_id,source_asset_path,source_revision, \
                 source_duration_ms,model_spec_id,background_asset_path,vocals_asset_path, \
                 vocals_sha256,background_sha256,background_sample_rate,background_sample_count, \
                 background_duration_ms,created_at) \
                 VALUES($1,'s',$1,'talk','/talk.mp4',$2,$3,$4,$5,$6,$7,$8,44100,$9,$3,1)",
            )
            .bind(id)
            .bind(format!("sha256:{}", "a".repeat(64)))
            .bind(duration_ms)
            .bind(model)
            .bind(format!("/{id}-background.wav"))
            .bind(format!("/{id}-vocals.wav"))
            .bind("b".repeat(64))
            .bind("c".repeat(64))
            .bind(samples)
            .execute(&pool)
            .await
        }
    };
    separate("spleeter", "spleeter-2stems-fp16-cpu-v1", 600_000)
        .await
        .expect("stored separation");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let carried: Vec<(String, String, i64)> = sqlx::query_as(
        "SELECT id,model_spec_id,source_duration_ms FROM spaces_speech_source_separations",
    )
    .fetch_all(&pool)
    .await
    .expect("carried separation");
    assert_eq!(
        carried,
        [(
            "spleeter".to_owned(),
            "spleeter-2stems-fp16-cpu-v1".to_owned(),
            600_000
        )]
    );
    separate("htdemucs", "htdemucs-q8_0-v1", 21_600_000)
        .await
        .expect("a six-hour separation is admitted");
}

/// 0.6.x read the model from Settings at execution time. Upgrading freezes the shipped default
/// into every choice that was already submitted — the transcription request, the active subtitle
/// run, the active reference candidate and the dubbing revision — so a retry keeps the model the
/// work was started with instead of silently following a later Settings change.
#[tokio::test]
async fn upgrading_0_6_x_freezes_user_model_choices() {
    use knovum_local_resources::model_catalog::LocalModelId;
    let pool = shipped(6).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('media','s','video',0,0,'{\"kind\":\"video\",\"title\":\"Talk\"}',1,1)",
    ] {
        sqlx::query(statement).execute(&pool).await.expect("fixture");
    }
    sqlx::query(
        "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,attempts,created_at,updated_at) \
         VALUES('transcribe','s','media','transcribe_media','pending','sha256:x',0,1,1)",
    )
    .execute(&pool)
    .await
    .expect("transcription job");

    let subtitle_input =
        json!({"actionId":"add-video-subtitles","actionVersion":1,"parameters":{},"inputs":{}});
    for (run, state, completed_at) in [
        ("subtitle", "running", None),
        ("subtitle-done", "succeeded", Some(2_i64)),
    ] {
        sqlx::query(
            "INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind,state, \
             policy_snapshot,input_snapshot,budget,created_at,updated_at,completed_at) \
             VALUES($1,'space','s','user','local-user','action',$2,'{}',$3,'{}',1,1,$4)",
        )
        .bind(run)
        .bind(state)
        .bind(subtitle_input.to_string())
        .bind(completed_at)
        .execute(&pool)
        .await
        .expect("subtitle run");
    }
    sqlx::query(
        "INSERT INTO spaces_run_steps(id,run_id,definition_node_id,instance_path,node_kind,state,resolved_input,created_at,updated_at) \
         VALUES('subtitle-step','subtitle','action','action','action','ready',$1,1,1)",
    )
    .bind(subtitle_input.to_string())
    .execute(&pool)
    .await
    .expect("subtitle step");

    sqlx::query(
        "INSERT INTO spaces_runs(id,scope_kind,home_space_id,principal_kind,principal_id,kind,state, \
         policy_snapshot,input_snapshot,budget,created_at,updated_at) \
         VALUES('candidate','application',NULL,'user','local-user','workflow','running','{}',$1,'{}',1,1)",
    )
    .bind(json!({"workflow":"speech_voice_candidate_v1","requestDigest":"d","referenceSource":null}).to_string())
    .execute(&pool)
    .await
    .expect("candidate run");
    let candidate_config = json!({
        "request":{"model":"mossNano","requestId":"candidate","language":"en","text":"hi","seed":0,
            "source":{"kind":"reference","sourcePath":"/v.wav","sourceRevision":"sha256:x",
                "startMs":0,"endMs":10000,"referenceText":null,"referenceTextConfirmed":false,"isolateVoice":true}},
        "referenceSource":null
    });
    sqlx::query(
        "INSERT INTO spaces_run_steps(id,run_id,definition_node_id,instance_path,node_kind,state,configuration,resolved_input,created_at,updated_at) \
         VALUES('candidate-step','candidate','candidate','candidate','speech_voice_candidate','ready',$1,'{}',1,1)",
    )
    .bind(candidate_config.to_string())
    .execute(&pool)
    .await
    .expect("candidate step");

    sqlx::query(
        "INSERT INTO spaces_speech_projects(id,space_id,source_node_id,project_type,title,created_at,updated_at) \
         VALUES('dub','s','media','video_dubbing','Dub',1,1)",
    )
    .execute(&pool)
    .await
    .expect("dubbing project");
    let dub_config = json!({
        "format":"mp4","video":{"assetPath":"/media.mp4","sourceRevision":format!("sha256:{}", "a".repeat(64)),"durationMs":1000},
        "background":null,"backgroundSeparation":null,"voiceGainDb":0,"backgroundGainDb":0,"translation":null,
        "preserveOriginalOutsideDialogue":false,"sourceDialogueIntervals":[],"retainOriginalTrack":false
    });
    sqlx::query(
        "INSERT INTO spaces_speech_project_revisions(id,project_id,revision,source_revision,pronunciation_lexicon,output_config,created_at) \
         VALUES('dub-rev','dub',1,'sha256:x','{}',$1,1)",
    )
    .bind(dub_config.to_string())
    .execute(&pool)
    .await
    .expect("dubbing revision");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    let frozen: String = sqlx::query_scalar(
        "SELECT model_spec_id FROM spaces_media_transcription_requests WHERE job_id='transcribe'",
    )
    .fetch_one(&pool)
    .await
    .expect("frozen transcription model");
    assert_eq!(
        frozen,
        serde_json::to_string(&LocalModelId::WhisperSmall).unwrap()
    );

    let run_input: String =
        sqlx::query_scalar("SELECT input_snapshot FROM spaces_runs WHERE id='subtitle'")
            .fetch_one(&pool)
            .await
            .expect("subtitle run input");
    let value: Value = serde_json::from_str(&run_input).unwrap();
    assert_eq!(value["parameters"]["transcriptionModel"], "whisperSmall");
    let step_input: String =
        sqlx::query_scalar("SELECT resolved_input FROM spaces_run_steps WHERE id='subtitle-step'")
            .fetch_one(&pool)
            .await
            .expect("subtitle step input");
    let value: Value = serde_json::from_str(&step_input).unwrap();
    assert_eq!(value["parameters"]["transcriptionModel"], "whisperSmall");
    let done: String =
        sqlx::query_scalar("SELECT input_snapshot FROM spaces_runs WHERE id='subtitle-done'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let done: Value = serde_json::from_str(&done).unwrap();
    assert!(done["parameters"].get("transcriptionModel").is_none());

    let raw: String =
        sqlx::query_scalar("SELECT configuration FROM spaces_run_steps WHERE id='candidate-step'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let value: Value = serde_json::from_str(&raw).unwrap();
    assert_eq!(
        value["request"]["source"]["referenceValidationModel"],
        "whisperSmall"
    );
    assert_eq!(value["request"]["source"]["isolationModel"], "htDemucs");

    let raw: String = sqlx::query_scalar(
        "SELECT output_config FROM spaces_speech_project_revisions WHERE id='dub-rev'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let value: Value = serde_json::from_str(&raw).unwrap();
    assert_eq!(value["autoBackgroundSeparationModel"], "htDemucs");
    crate::spaces::speech_studio::video_config::parse(&value)
        .expect("the upgraded dubbing config parses with its frozen model");
}

#[tokio::test]
async fn upgrading_0_0_7_unfreezes_unfinished_visual_targets() {
    let pool = shipped(7).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    sqlx::query(
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n','s','image',0,0,'{\"kind\":\"image\",\"title\":\"Pic\",\"sourceRevision\":\"rev\"}',1,1)",
    )
    .execute(&pool)
    .await
    .expect("node");
    let target = r#"{"type":"agent","runtimeKind":"open_code"}"#;
    for (id, status, rev) in [
        ("pending-visual", "pending", "rev-1"),
        ("running-visual", "running", "rev-2"),
        ("failed-visual", "failed", "rev-3"),
        ("waiting-visual", "awaiting_configuration", "rev-4"),
        ("done-visual", "succeeded", "rev-5"),
        ("cancelled-visual", "cancelled", "rev-6"),
    ] {
        sqlx::query(
            "INSERT INTO spaces_enrichment_jobs(id,space_id,node_id,job_type,status,source_revision,execution_target,created_at,updated_at) \
             VALUES($1,'s','n','analyze_visual',$2,$3,$4,1,1)",
        )
        .bind(id)
        .bind(status)
        .bind(rev)
        .bind(target)
        .execute(&pool)
        .await
        .expect("visual job");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let rows: Vec<(String, Option<String>)> =
        sqlx::query_as("SELECT id, execution_target FROM spaces_enrichment_jobs ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("visual jobs");
    assert_eq!(
        rows,
        [
            ("cancelled-visual".into(), Some(target.into())),
            ("done-visual".into(), Some(target.into())),
            ("failed-visual".into(), None),
            ("pending-visual".into(), None),
            ("running-visual".into(), None),
            ("waiting-visual".into(), None),
        ]
    );
}

#[tokio::test]
async fn upgrading_0_0_8_unifies_action_ids_adds_annotations_and_grounded_source() {
    let pool = shipped(8).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('doc','s','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Doc\",\"markdown\":\"Body\"}',1,1),\
               ('pic','s','image',0,0,'{\"kind\":\"image\",\"title\":\"Pic\",\"sourceRevision\":\"rev\"}',1,1)",
        "INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at,completed_at) \
         VALUES('d-doc','s','doc','draft-document',1,'ai','completed',1,1,2),\
               ('d-img','s','pic','generate-visualization',1,'ai','completed',1,1,2)",
        "INSERT INTO spaces_grounded_documents(derivation_id,citations,execution_source) \
         VALUES('d-doc','[]','{}')",
    ] {
        sqlx::query(statement).execute(&pool).await.expect("fixture");
    }
    let digest = "a".repeat(64);
    for (id, action_id, key) in [
        ("inv-1", "draft-script", "k1"),
        ("inv-2", "create-note", "k2"),
        ("inv-3", "list-space-contents", "k3"),
    ] {
        sqlx::query(
            "INSERT INTO spaces_action_invocations(id,principal_kind,principal_id,space_id,action_id,action_version,idempotency_key,request_digest,outcome_kind,outcome,created_at) \
             VALUES($1,'user','u','s',$2,1,$3,$4,'projection','{}',1)",
        )
        .bind(id)
        .bind(action_id)
        .bind(key)
        .bind(&digest)
        .execute(&pool)
        .await
        .expect("invocation");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let derivations: Vec<(String, String)> =
        sqlx::query_as("SELECT id, action_kind FROM spaces_knowledge_derivations ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("derivations");
    assert_eq!(
        derivations,
        [
            ("d-doc".into(), "generate-document".into()),
            ("d-img".into(), "generate-image".into()),
        ]
    );
    let invocations: Vec<(String, String)> =
        sqlx::query_as("SELECT id, action_id FROM spaces_action_invocations ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("invocations");
    assert_eq!(
        invocations,
        [
            ("inv-1".into(), "generate-document".into()),
            ("inv-2".into(), "create-node".into()),
            ("inv-3".into(), "list-nodes".into()),
        ]
    );
    let source_markdown: Option<String> = sqlx::query_scalar(
        "SELECT source_markdown FROM spaces_grounded_documents WHERE derivation_id='d-doc'",
    )
    .fetch_one(&pool)
    .await
    .expect("grounded document");
    assert_eq!(source_markdown, None);
    sqlx::query(
        "INSERT INTO spaces_node_annotations(id,space_id,node_id,source_revision,kind,locator,created_at,updated_at) \
         VALUES('ann-1','s','doc','rev','highlight','{\"sourceRevision\":\"rev\",\"location\":{\"kind\":\"markdown\"}}',1,1)",
    )
    .execute(&pool)
    .await
    .expect("node annotations table is ready");
}

#[tokio::test]
async fn upgrading_0_5_adds_wikilinks_index_and_relation_origin_default() {
    let pool = shipped(12).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n1','s','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"A\",\"text\":\"\"}',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n2','s','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"B\",\"text\":\"\"}',1,1)",
        "INSERT INTO spaces_relations(id,space_id,source_id,target_id,kind,rationale,status,actor_kind,created_at,updated_at) \
         VALUES('r1','s','n1','n2','reference','manual note','active','human',1,1)",
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let origin: String = sqlx::query_scalar("SELECT origin FROM spaces_relations WHERE id = 'r1'")
        .fetch_one(&pool)
        .await
        .expect("origin");
    assert_eq!(origin, "asserted");
    sqlx::query(
        "INSERT INTO spaces_wikilinks(id,space_id,source_node_id,target_node_id,target_title,target_title_norm,alias,context_snippet,occurrence_index,updated_at) \
         VALUES('w1','s','n1','n2','B','b',NULL,'See B',0,1)",
    )
    .execute(&pool)
    .await
    .expect("wikilinks table is ready");
}

#[tokio::test]
async fn upgrading_0_5_1_adds_performance_indexes_without_altering_data() {
    let pool = shipped(13).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
         VALUES('n1','s','markdown',0,0,'{\"kind\":\"markdown\",\"title\":\"Notes\",\"knowledgeRevision\":\"k1\"}',1,1)",
        "INSERT INTO spaces_conversations(id,space_id,title,created_at,updated_at) \
         VALUES('c1','s','Chat',1,1)",
        "INSERT INTO spaces_conversation_messages(id,conversation_id,branch_id,role,content,created_at) \
         VALUES('m1','c1','c1','user','{\"parts\":[{\"type\":\"text\",\"text\":\"hi\"}],\"citations\":[]}',1)",
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let plan: Vec<String> = sqlx::query(
        "EXPLAIN QUERY PLAN SELECT id FROM spaces_conversation_messages \
         WHERE conversation_id='c1' AND branch_id='c1' ORDER BY created_at DESC, rowid DESC LIMIT 100",
    )
    .fetch_all(&pool)
    .await
    .expect("query plan")
    .into_iter()
    .map(|row| sqlx::Row::get::<String, _>(&row, "detail"))
    .collect();
    assert!(
        plan.iter().all(|detail| !detail.contains("TEMP B-TREE")),
        "conversation pagination should use the branch_order index without a temp B-tree: {plan:?}"
    );
}

#[tokio::test]
async fn upgrading_0_6_unifies_space_action_ids_v2() {
    let pool = shipped(14).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    let digest = "b".repeat(64);
    for (id, action_id, key) in [
        ("inv-list", "list-space-resources", "k-list"),
        ("inv-search", "search-knowledge", "k-search"),
        ("inv-keep", "read-node", "k-keep"),
    ] {
        sqlx::query(
            "INSERT INTO spaces_action_invocations(id,principal_kind,principal_id,space_id,action_id,action_version,idempotency_key,request_digest,outcome_kind,outcome,created_at) \
             VALUES($1,'user','u','s',$2,1,$3,$4,'projection','{}',1)",
        )
        .bind(id)
        .bind(action_id)
        .bind(key)
        .bind(&digest)
        .execute(&pool)
        .await
        .expect("invocation");
    }

    sqlx::query(
        "INSERT INTO spaces_authorization_grants(\
           id,principal_kind,principal_id,scope_kind,home_space_id,read_space_ids,write_space_ids,action_ids,valid_until,created_at\
         ) VALUES('grant-1','builtin_agent','t1','space','s','[\"s\"]','[\"s\"]', \
           '[\"list-space-resources\",\"search-knowledge\",\"read-node\"]',999999,1)",
    )
    .execute(&pool)
    .await
    .expect("grant");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let invocations: Vec<(String, String)> =
        sqlx::query_as("SELECT id, action_id FROM spaces_action_invocations ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("invocations");
    assert_eq!(
        invocations,
        [
            ("inv-keep".into(), "read-node".into()),
            ("inv-list".into(), "list-nodes".into()),
            ("inv-search".into(), "search-nodes".into()),
        ]
    );
    let migrated_grant: String =
        sqlx::query_scalar("SELECT action_ids FROM spaces_authorization_grants WHERE id='grant-1'")
            .fetch_one(&pool)
            .await
            .expect("grant");
    let mut grant_actions: Vec<String> = serde_json::from_str(&migrated_grant).unwrap();
    grant_actions.sort();
    assert_eq!(
        grant_actions,
        vec![
            "list-nodes".to_owned(),
            "read-node".to_owned(),
            "search-nodes".to_owned(),
        ]
    );
}

#[tokio::test]
async fn upgrading_0_6_1_cleans_node_tag_chunks() {
    let pool = shipped(15).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n1','s','markdown',0,0,'{"kind":"markdown","title":"Pose Guide","tags":["pose","POSE-ATLAS"]}',1,1)"#,
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);
    let cleaned: String =
        sqlx::query_scalar("SELECT text FROM spaces_knowledge_chunks WHERE id = 'node:n1'")
            .fetch_one(&pool)
            .await
            .expect("migrated chunk");
    assert!(cleaned.contains("Pose Guide"), "{cleaned}");
    assert!(cleaned.contains("pose POSE-ATLAS"), "{cleaned}");
    assert!(!cleaned.contains("[\""), "{cleaned}");

    sqlx::query(
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('n2','s','markdown',0,0,'{"kind":"markdown","title":"Fresh","tags":["alpha","beta"]}',2,2)"#,
    )
    .execute(&pool)
    .await
    .expect("post-upgrade insert");
    let inserted: String =
        sqlx::query_scalar("SELECT text FROM spaces_knowledge_chunks WHERE id = 'node:n2'")
            .fetch_one(&pool)
            .await
            .expect("inserted chunk");
    assert!(inserted.contains("alpha beta"), "{inserted}");
    assert!(!inserted.contains("[\""), "{inserted}");
}

#[tokio::test]
async fn upgrading_0_6_2_renames_asset_and_video_edit_size_fields() {
    let pool = shipped(16).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");

    let image_with_size = json!({
        "kind": "image",
        "title": "Photo",
        "assetPath": "/assets/photo.png",
        "fileName": "photo.png",
        "size": 1024
    });
    let image_with_null_size = json!({
        "kind": "image",
        "title": "Null Size Photo",
        "assetPath": "/assets/null.png",
        "fileName": "null.png",
        "size": Value::Null
    });
    let file_with_entries = json!({
        "kind": "file",
        "title": "Archive",
        "assetPath": "/assets/archive.zip",
        "fileName": "archive.zip",
        "size": 2048,
        "entries": [
            { "path": "a.txt", "kind": "file", "size": 512 },
            { "path": "b.txt", "kind": "file", "size": Value::Null }
        ]
    });
    let file_with_dirty_entries = json!({
        "kind": "file",
        "title": "Dirty Archive",
        "assetPath": "/assets/dirty.zip",
        "fileName": "dirty.zip",
        "entries": [
            "raw-string-entry",
            { "path": "c.txt", "size": 256 }
        ]
    });
    let video_empty_overlays_with_items = json!({
        "kind": "video",
        "title": "Edited Video",
        "assetPath": "/assets/clip.mp4",
        "fileName": "clip.mp4",
        "sourceRevision": "rev-1",
        "size": 4096,
        "videoEditProject": {
            "version": 1,
            "sourceRevision": "rev-1",
            "assets": [{
                "nodeId": "source",
                "sourceRevision": "rev-1",
                "kind": "video",
                "durationMs": 8000,
                "width": 1080,
                "height": 1920
            }],
            "output": {
                "width": 1080,
                "height": 1920,
                "frameRate": 30,
                "background": "#000000"
            },
            "videoTrack": {
                "clips": [{
                    "id": "d51a4384-70ab-4b44-90cc-3bfcf0f5342f",
                    "assetId": "source",
                    "sourceInMs": 1000,
                    "sourceOutMs": 3000,
                    "timelineStartMs": 0,
                    "volume": 1,
                    "fadeInMs": 0,
                    "fadeOutMs": 0,
                    "transform": {
                        "x": 0,
                        "y": 0,
                        "scale": 1,
                        "rotation": 0,
                        "opacity": 1,
                        "fit": "contain",
                        "flipHorizontal": false,
                        "flipVertical": false
                    }
                }]
            },
            "transitions": [],
            "audioTrack": { "clips": [] },
            "textTrack": {
                "overlays": [],
                "items": [{
                    "id": "d51a4384-70ab-4b44-90cc-3bfcf0f5341f",
                    "startMs": 0,
                    "endMs": 2000,
                    "text": "Title",
                    "x": 0.5,
                    "y": 0.5,
                    "style": {
                        "family": "sans",
                        "weight": 600,
                        "italic": false,
                        "size": 48,
                        "color": "#ffffff",
                        "align": "center",
                        "decoration": "plain",
                        "decorationStrength": 0,
                        "decorationColor": "#000000"
                    }
                }]
            }
        }
    });
    let video_null_style_size = json!({
        "kind": "video",
        "title": "Null Style Size",
        "assetPath": "/assets/null-style.mp4",
        "fileName": "null-style.mp4",
        "videoEditProject": {
            "textTrack": {
                "overlays": [{
                    "id": "o1",
                    "style": { "size": Value::Null }
                }]
            }
        }
    });
    let video_dirty_track = json!({
        "kind": "video",
        "title": "Dirty Track",
        "assetPath": "/assets/dirty.mp4",
        "fileName": "dirty.mp4",
        "videoEditProject": {
            "textTrack": {
                "overlays": "not-an-array",
                "items": 123
            }
        }
    });
    let video_string_overlay = json!({
        "kind": "video",
        "title": "String Overlay",
        "assetPath": "/assets/string-overlay.mp4",
        "fileName": "string-overlay.mp4",
        "videoEditProject": {
            "textTrack": {
                "items": ["raw-overlay", { "id": "o2", "style": { "size": 32 } }]
            }
        }
    });

    for (id, kind, data) in [
        ("img-sized", "image", &image_with_size),
        ("img-null", "image", &image_with_null_size),
        ("file-entries", "file", &file_with_entries),
        ("file-dirty", "file", &file_with_dirty_entries),
        ("vid-items", "video", &video_empty_overlays_with_items),
        ("vid-null-style", "video", &video_null_style_size),
        ("vid-dirty-scalar", "video", &video_dirty_track),
        ("vid-dirty-str", "video", &video_string_overlay),
    ] {
        sqlx::query(
            "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at) \
             VALUES($1,'s',$2,0,0,$3,1,1)",
        )
        .bind(id)
        .bind(kind)
        .bind(serde_json::to_string(data).expect("serialize node"))
        .execute(&pool)
        .await
        .expect("insert node");
    }

    sqlx::query(
        "INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at,deleted_at) \
         VALUES('img-trashed','s','image',0,0,$1,1,1,1)",
    )
    .bind(serde_json::to_string(&image_with_size).expect("serialize trashed node"))
    .execute(&pool)
    .await
    .expect("insert trashed node");

    // History patches only store node presence and structure layout (never node payload JSON),
    // so migration 0017 must preserve spaces_edit_history to keep soft-deleted nodes restorable.
    sqlx::query(
        r#"INSERT INTO spaces_edit_history(space_id,patch,history_group_id,undone,created_at)
           VALUES('s','{"nodes":[{"id":"img-trashed","before":true,"after":false}]}',NULL,0,1)"#,
    )
    .execute(&pool)
    .await
    .expect("edit history");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");

    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    let history_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spaces_edit_history")
        .fetch_one(&pool)
        .await
        .expect("history count");
    assert_eq!(history_count, 1);

    let trashed_data: Value = serde_json::from_str(
        &sqlx::query_scalar::<_, String>("SELECT data FROM spaces_nodes WHERE id = 'img-trashed'")
            .fetch_one(&pool)
            .await
            .expect("trashed node survives"),
    )
    .expect("parse trashed node json");
    assert_eq!(trashed_data.get("size"), None);
    assert_eq!(trashed_data.get("sizeBytes"), Some(&json!(1024)));

    let load_data = |id: &'static str| {
        let pool = pool.clone();
        async move {
            let raw: String = sqlx::query_scalar("SELECT data FROM spaces_nodes WHERE id = $1")
                .bind(id)
                .fetch_one(&pool)
                .await
                .expect("load node");
            serde_json::from_str::<Value>(&raw).expect("parse node json")
        }
    };

    let img_sized = load_data("img-sized").await;
    assert_eq!(img_sized.get("size"), None);
    assert_eq!(img_sized.get("sizeBytes"), Some(&json!(1024)));

    let img_null = load_data("img-null").await;
    assert_eq!(img_null.get("size"), None);
    assert_eq!(img_null.get("sizeBytes"), None);

    let file_entries = load_data("file-entries").await;
    assert_eq!(file_entries.get("size"), None);
    assert_eq!(file_entries.get("sizeBytes"), Some(&json!(2048)));
    assert_eq!(file_entries["entries"][0].get("size"), None);
    assert_eq!(
        file_entries["entries"][0].get("sizeBytes"),
        Some(&json!(512))
    );
    assert_eq!(file_entries["entries"][1].get("size"), None);
    assert_eq!(file_entries["entries"][1].get("sizeBytes"), None);

    let file_dirty = load_data("file-dirty").await;
    assert_eq!(file_dirty["entries"][0], json!("raw-string-entry"));
    assert_eq!(file_dirty["entries"][1].get("sizeBytes"), Some(&json!(256)));

    let vid_items = load_data("vid-items").await;
    assert_eq!(vid_items.get("size"), None);
    assert_eq!(vid_items.get("sizeBytes"), Some(&json!(4096)));
    assert_eq!(vid_items.get("videoEditProject"), None);

    for id in ["vid-null-style", "vid-dirty-scalar", "vid-dirty-str"] {
        assert_eq!(load_data(id).await.get("videoEditProject"), None);
    }

    let mut tx = pool.begin().await.expect("tx");
    for (kind, data) in [
        ("image", &img_sized),
        ("image", &img_null),
        ("file", &file_entries),
        ("video", &vid_items),
    ] {
        let mut candidate = data.clone();
        crate::spaces::knowledge::validation::normalize_node(&mut tx, "s", kind, &mut candidate)
            .await
            .expect("upgraded node passes validation");
    }
    tx.rollback().await.expect("rollback");
}

#[tokio::test]
async fn upgrading_allows_speech_productions_to_follow_moved_source_nodes() {
    let pool = shipped(17).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('inbox','inbox','Inbox',1,1)",
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('dest','space','Dest',1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('story','inbox','markdown',0,0,'{"kind":"markdown","title":"Moon Boat"}',1,1)"#,
        "INSERT INTO spaces_speech_projects(id,space_id,source_node_id,project_type,title,created_at,updated_at)
           VALUES('proj','inbox','story','audiobook','Moon Boat',1,1)",
        r#"INSERT INTO spaces_speech_project_revisions(id,project_id,revision,source_revision,pronunciation_lexicon,output_config,created_at)
           VALUES('rev','proj',1,'rev1','{}','{}',1)"#,
        "INSERT INTO spaces_speech_asset_publications(id,scope_kind,space_id,owner_kind,owner_id,asset_path,sha256,created_at)
           VALUES('pub','space','inbox','project_output','rev','/assets/moon.mp3','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',1)",
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    sqlx::query("UPDATE spaces_nodes SET space_id='dest', updated_at=2 WHERE id='story'")
        .execute(&pool)
        .await
        .expect("move source node");

    let project_space: String =
        sqlx::query_scalar("SELECT space_id FROM spaces_speech_projects WHERE id='proj'")
            .fetch_one(&pool)
            .await
            .expect("project");
    let pub_space: String =
        sqlx::query_scalar("SELECT space_id FROM spaces_speech_asset_publications WHERE id='pub'")
            .fetch_one(&pool)
            .await
            .expect("publication");
    assert_eq!(project_space, "dest");
    assert_eq!(pub_space, "dest");
}

#[tokio::test]
async fn upgrading_drops_legacy_video_edit_project_payload() {
    let pool = shipped(18).await;
    for statement in [
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
        r#"INSERT INTO spaces_nodes(id,space_id,kind,initial_x,initial_y,data,created_at,updated_at)
           VALUES('vid','s','video',0,0,'{"kind":"video","title":"Clip","assetPath":"/assets/clip.mp4","fileName":"clip.mp4","sizeBytes":4096,"videoEditProject":{"version":1,"clips":[]}}',1,1)"#,
    ] {
        sqlx::query(statement)
            .execute(&pool)
            .await
            .expect("fixture");
    }

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    let raw: String = sqlx::query_scalar("SELECT data FROM spaces_nodes WHERE id='vid'")
        .fetch_one(&pool)
        .await
        .expect("upgraded video node");
    let data: Value = serde_json::from_str(&raw).expect("video json");
    assert!(data.get("videoEditProject").is_none());
    assert_eq!(
        data.get("assetPath").and_then(Value::as_str),
        Some("/assets/clip.mp4")
    );

    let mut tx = pool.begin().await.expect("tx");
    let mut candidate = data.clone();
    crate::spaces::knowledge::validation::normalize_node(&mut tx, "s", "video", &mut candidate)
        .await
        .expect("upgraded video node passes strict validation");
    tx.rollback().await.expect("rollback");
}

#[tokio::test]
async fn upgrading_adds_social_publishing_history_tables() {
    let pool = shipped(19).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    sqlx::query(
        "INSERT INTO spaces_publish_records(id,space_id,platform_id,delivery_channel,status,payload_json,created_at,updated_at)
         VALUES('p1','s','x','browser_extension','queued','{}',1,1)",
    )
    .execute(&pool)
    .await
    .expect("insert publish record after upgrade");
}

#[tokio::test]
async fn upgrading_adds_social_publishing_v2_diagnostic_columns() {
    let pool = shipped(20).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    sqlx::query(
        "INSERT INTO spaces_publish_records(id,space_id,platform_id,delivery_channel,status,payload_json,created_at,updated_at)
         VALUES('p-v1','s','xiaohongshu','browser_extension','ready_to_publish','{}',1,1)",
    )
    .execute(&pool)
    .await
    .expect("v1 row");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    let (diag, hash): (String, String) = sqlx::query_as(
        "SELECT diagnostics_json, content_hash FROM spaces_publish_records WHERE id = 'p-v1'",
    )
    .fetch_one(&pool)
    .await
    .expect("v2 columns");
    assert_eq!(diag, "[]");
    assert_eq!(hash, "");
}

#[tokio::test]
async fn upgrading_adds_social_publishing_v3_metrics_and_drift_columns() {
    let pool = shipped(21).await;
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s','space','S',1,1)",
    )
    .execute(&pool)
    .await
    .expect("space");
    sqlx::query(
        "INSERT INTO spaces_publish_records(id,space_id,platform_id,delivery_channel,status,payload_json,created_at,updated_at)
         VALUES('p-v2','s','juejin','browser_extension','published','{}',1,1)",
    )
    .execute(&pool)
    .await
    .expect("v2 row");
    sqlx::query(
        "INSERT INTO spaces_publish_record_sources(record_id,node_id,sort_order,source_kind,source_title)
         VALUES('p-v2','n1',0,'markdown','Note')",
    )
    .execute(&pool)
    .await
    .expect("v2 source row");

    crate::spaces::db::migrate(&pool).await.expect("upgrade");
    assert_eq!(schema(&pool).await, schema(&migrated().await).await);

    sqlx::query(
        "INSERT INTO spaces_publish_metrics_daily(record_id,day,views,likes,collected_at)
         VALUES('p-v2','2026-12-26',100,12,1000)",
    )
    .execute(&pool)
    .await
    .expect("v3 metrics daily row");
    let source_updated: Option<i64> = sqlx::query_scalar(
        "SELECT source_updated_at FROM spaces_publish_record_sources WHERE record_id = 'p-v2'",
    )
    .fetch_one(&pool)
    .await
    .expect("v3 source_updated_at column");
    assert!(source_updated.is_none());
}
