use serde_json::json;
use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};

use crate::spaces::{
    action_execution::{execute_immediate, ImmediateActionRequest, PreTransactionResources},
    authorization::{Principal, PrincipalKind},
    db,
    queries::knowledge_projection::{
        list_nodes, load_structure_overview, search_knowledge, NodeListFilter, SearchFilter,
        SearchOutputMode,
    },
    structure,
};

async fn seeded_space() -> (SqlitePool, Vec<String>) {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces(id,kind,title,created_at,updated_at) VALUES('s1','space','S1',1,1)",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut tx = db::begin_write(&pool).await.unwrap();
    structure::repository::initialize_empty_in_transaction(&mut tx, "s1")
        .await
        .unwrap();
    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "agent-1".into(),
    };
    let mut ids = Vec::new();
    for (idx, (kind, title, tags, body)) in [
        (
            "note",
            "Note One",
            json!(["alpha", "pinned"]),
            "quantum lattice note",
        ),
        ("markdown", "Doc Two", json!(["beta"]), "quantum field doc"),
        ("note", "Note Three", json!(["alpha"]), "classical notes"),
    ]
    .into_iter()
    .enumerate()
    {
        let receipt = crate::spaces::action_execution::node_actions::create::execute(
            &mut tx,
            None,
            &principal,
            None,
            "s1",
            &json!({
                "kind": kind,
                "title": title,
                "content": body,
                "tags": tags
            }),
            None,
            10 + idx as i64,
        )
        .await
        .unwrap();
        ids.push(receipt["nodeId"].as_str().unwrap().to_owned());
    }
    tx.commit().await.unwrap();
    (pool, ids)
}

#[tokio::test]
async fn atomic_structure_actions_manage_sections_groups_arrangement_and_filtered_queries() {
    let (pool, ids) = seeded_space().await;
    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "agent-1".into(),
    };
    let n1 = &ids[0];
    let n2 = &ids[1];
    let n3 = &ids[2];

    let mut tx = db::begin_write(&pool).await.unwrap();

    // 1. create-section wrapping n1 and n2
    let sec = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-sec-create",
            space_id: "s1",
            action_id: "create-section",
            parameters: &json!({
                "title": "Physics",
                "nodeIds": [n1, n2],
                "autoLayout": true
            }),
            pre_tx: PreTransactionResources::default(),
            now: 20,
        },
    )
    .await
    .unwrap();
    let section_id = sec["sectionId"].as_str().unwrap().to_owned();

    // 2. get-structure reflects the section and its domain nodeIds
    let overview =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    assert_eq!(overview["sections"].as_array().unwrap().len(), 1);
    assert_eq!(overview["sections"][0]["sectionId"], section_id);
    assert_eq!(overview["sections"][0]["title"], "Physics");
    assert_eq!(overview["sections"][0]["autoLayout"], true);
    let member_ids: Vec<&str> = overview["sections"][0]["nodeIds"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap())
        .collect();
    assert!(member_ids.contains(&n1.as_str()));
    assert!(member_ids.contains(&n2.as_str()));
    assert_eq!(overview["unsectionedNodeIds"], json!([n3]));

    // 3. list-nodes & search-nodes filter by kind, tag, and sectionId
    let in_sec = list_nodes(
        &mut tx,
        "s1",
        &NodeListFilter {
            offset: 0,
            limit: 20,
            kind: None,
            tag: None,
            section_id: Some(section_id.clone()),
        },
    )
    .await
    .unwrap();
    assert_eq!(in_sec.total_nodes, 2);

    let alpha_notes = list_nodes(
        &mut tx,
        "s1",
        &NodeListFilter {
            offset: 0,
            limit: 20,
            kind: Some("note".into()),
            tag: Some("alpha".into()),
            section_id: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(alpha_notes.total_nodes, 2);

    let filtered_search = search_knowledge(
        &mut tx,
        "s1",
        &SearchFilter {
            query: "quantum".into(),
            limit: 10,
            node_ids: None,
            roles: None,
            kind: Some("markdown".into()),
            tag: Some("beta".into()),
            section_id: Some(section_id.clone()),
            mode: SearchOutputMode::Passages,
        },
    )
    .await
    .unwrap();
    assert_eq!(filtered_search.as_array().unwrap().len(), 1);
    assert_eq!(filtered_search[0]["nodeId"], n2.as_str());

    // 4. update-section (rename + collapse + disable autoLayout)
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-sec-update",
            space_id: "s1",
            action_id: "update-section",
            parameters: &json!({
                "sectionId": section_id,
                "title": "Quantum Physics",
                "collapsed": true,
                "autoLayout": false
            }),
            pre_tx: PreTransactionResources::default(),
            now: 21,
        },
    )
    .await
    .unwrap();
    let overview2 =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    assert_eq!(overview2["sections"][0]["title"], "Quantum Physics");
    assert_eq!(overview2["sections"][0]["collapsed"], true);

    // Uncollapse so we can move nodes in & arrange
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-sec-uncollapse",
            space_id: "s1",
            action_id: "update-section",
            parameters: &json!({"sectionId": section_id, "collapsed": false}),
            pre_tx: PreTransactionResources::default(),
            now: 22,
        },
    )
    .await
    .unwrap();

    // 5. move-nodes-to-section (add n3 in, then move n1 back to root)
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-move-in",
            space_id: "s1",
            action_id: "move-nodes-to-section",
            parameters: &json!({"nodeIds": [n3], "sectionId": section_id}),
            pre_tx: PreTransactionResources::default(),
            now: 23,
        },
    )
    .await
    .unwrap();
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-move-root",
            space_id: "s1",
            action_id: "move-nodes-to-section",
            parameters: &json!({"nodeIds": [n1], "sectionId": null}),
            pre_tx: PreTransactionResources::default(),
            now: 24,
        },
    )
    .await
    .unwrap();
    let overview3 =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    assert_eq!(overview3["unsectionedNodeIds"], json!([n1]));
    assert_eq!(
        overview3["sections"][0]["nodeIds"]
            .as_array()
            .unwrap()
            .len(),
        2
    );

    // 6. create-group, update-group, arrange-nodes, dissolve-group, dissolve-section
    let grp = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-grp-create",
            space_id: "s1",
            action_id: "create-group",
            parameters: &json!({"nodeIds": [n2, n3], "title": "Cluster"}),
            pre_tx: PreTransactionResources::default(),
            now: 25,
        },
    )
    .await
    .unwrap();
    let group_id = grp["groupId"].as_str().unwrap().to_owned();
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-grp-update",
            space_id: "s1",
            action_id: "update-group",
            parameters: &json!({"groupId": group_id, "title": "Renamed Cluster"}),
            pre_tx: PreTransactionResources::default(),
            now: 26,
        },
    )
    .await
    .unwrap();
    let overview4 =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    assert_eq!(overview4["groups"].as_array().unwrap().len(), 1);
    assert_eq!(overview4["groups"][0]["title"], "Renamed Cluster");

    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-grp-dissolve",
            space_id: "s1",
            action_id: "dissolve-group",
            parameters: &json!({"groupId": group_id}),
            pre_tx: PreTransactionResources::default(),
            now: 27,
        },
    )
    .await
    .unwrap();
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-arrange",
            space_id: "s1",
            action_id: "arrange-nodes",
            parameters: &json!({"nodeIds": [n2, n3], "mode": "grid", "gap": 24}),
            pre_tx: PreTransactionResources::default(),
            now: 28,
        },
    )
    .await
    .unwrap();
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-arrange-section",
            space_id: "s1",
            action_id: "arrange-nodes",
            parameters: &json!({"sectionId": section_id, "mode": "row", "gap": 32}),
            pre_tx: PreTransactionResources::default(),
            now: 28,
        },
    )
    .await
    .unwrap();
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-sec-dissolve",
            space_id: "s1",
            action_id: "dissolve-section",
            parameters: &json!({"sectionId": section_id}),
            pre_tx: PreTransactionResources::default(),
            now: 29,
        },
    )
    .await
    .unwrap();

    let final_overview =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    assert!(final_overview["sections"].as_array().unwrap().is_empty());
    assert!(final_overview["groups"].as_array().unwrap().is_empty());
    assert_eq!(
        final_overview["unsectionedNodeIds"]
            .as_array()
            .unwrap()
            .len(),
        3
    );
    tx.commit().await.unwrap();
}

#[tokio::test]
async fn knowledge_health_review_provenance_and_delete_actor_attribution_work_end_to_end() {
    let (pool, ids) = seeded_space().await;
    let src = &ids[0];
    let claim = &ids[1];
    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "agent-auditor".into(),
    };

    // Seed an active provenance row pinned to an outdated source_revision so
    // list-knowledge-health reports it as `stale-provenance`.
    let mut tx = db::begin_write(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO spaces_provenance(id,space_id,target_kind,target_id,source_node_id,source_revision,locator,quote,status,actor_kind,created_at,updated_at) \
         VALUES('prov-1','s1','node',$1,$2,'node1:stale-old-rev','{\"sourceRevision\":\"node1:stale-old-rev\",\"location\":{\"kind\":\"node\"}}','stale quote','active','human',1,1)",
    )
    .bind(claim)
    .bind(src)
    .execute(&mut *tx)
    .await
    .unwrap();

    let health = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-health",
            space_id: "s1",
            action_id: "list-knowledge-health",
            parameters: &json!({"kind": "stale-provenance"}),
            pre_tx: PreTransactionResources::default(),
            now: 30,
        },
    )
    .await
    .unwrap();
    let issues = health["issues"].as_array().unwrap();
    assert_eq!(issues.len(), 1);
    assert_eq!(issues[0]["kind"], "stale-provenance");
    assert_eq!(issues[0]["provenanceId"], "prov-1");

    // Reverify provenance -> supersedes prov-1 with a new active provenance at current revision
    let reviewed = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-review-1",
            space_id: "s1",
            action_id: "review-provenance",
            parameters: &json!({
                "provenanceId": "prov-1",
                "decision": "reverify",
                "reason": "Checked against updated source"
            }),
            pre_tx: PreTransactionResources::default(),
            now: 31,
        },
    )
    .await
    .unwrap();
    assert_eq!(reviewed["status"], "active");
    let new_prov_id = reviewed["newProvenanceId"].as_str().unwrap().to_owned();

    // Invalidate the newly reverified provenance
    let invalidated = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-review-2",
            space_id: "s1",
            action_id: "review-provenance",
            parameters: &json!({
                "provenanceId": new_prov_id,
                "decision": "invalidate"
            }),
            pre_tx: PreTransactionResources::default(),
            now: 32,
        },
    )
    .await
    .unwrap();
    assert_eq!(invalidated["status"], "invalidated");

    // delete-nodes attributes the deletion event to the agent principal (not hardcoded "human")
    execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-delete-attr",
            space_id: "s1",
            action_id: "delete-nodes",
            parameters: &json!({"nodeIds": [claim]}),
            pre_tx: PreTransactionResources::default(),
            now: 33,
        },
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();

    let (actor_kind, actor_id): (String, Option<String>) = sqlx::query_as(
        "SELECT actor_kind, actor_id FROM spaces_knowledge_events WHERE space_id='s1' AND entity_kind='node' AND entity_id=$1 AND event_kind='invalidated' ORDER BY created_at DESC LIMIT 1",
    )
    .bind(claim)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(actor_kind, "builtin_agent");
    assert_eq!(actor_id.as_deref(), Some("agent-auditor"));
}

#[tokio::test]
async fn arrange_sections_preserves_caller_order_and_eliminates_overlap() {
    let (pool, _) = seeded_space().await;
    let principal = Principal {
        kind: PrincipalKind::BuiltinAgent,
        id: "agent-layout".into(),
    };
    let mut tx = db::begin_write(&pool).await.unwrap();
    let mut section_ids = Vec::new();
    for idx in 1..=5 {
        let receipt = execute_immediate(
            &mut tx,
            ImmediateActionRequest {
                app: None,
                principal: &principal,
                run_id: None,
                invocation_id: &format!("inv-sec-{idx}"),
                space_id: "s1",
                action_id: "create-section",
                parameters: &json!({ "title": format!("0{idx} Section"), "autoLayout": true }),
                pre_tx: PreTransactionResources::default(),
                now: 100 + idx,
            },
        )
        .await
        .unwrap();
        section_ids.push(receipt["sectionId"].as_str().unwrap().to_owned());
    }
    let arranged = execute_immediate(
        &mut tx,
        ImmediateActionRequest {
            app: None,
            principal: &principal,
            run_id: None,
            invocation_id: "inv-arrange-sections-row",
            space_id: "s1",
            action_id: "arrange-nodes",
            parameters: &json!({
                "sectionIds": section_ids,
                "mode": "row",
                "gap": 64
            }),
            pre_tx: PreTransactionResources::default(),
            now: 120,
        },
    )
    .await
    .unwrap();
    assert_eq!(arranged["arrangedSectionIds"].as_array().unwrap().len(), 5);
    let overview =
        serde_json::to_value(load_structure_overview(&mut tx, "s1").await.unwrap()).unwrap();
    tx.commit().await.unwrap();
    let sections = overview["sections"].as_array().unwrap();
    let mut prev_right = f64::NEG_INFINITY;
    for sec_id in &section_ids {
        let sec = sections
            .iter()
            .find(|item| item["sectionId"].as_str() == Some(sec_id.as_str()))
            .unwrap();
        let x = sec["position"]["x"].as_f64().unwrap();
        let y = sec["position"]["y"].as_f64().unwrap();
        let w = sec["size"]["width"].as_f64().unwrap();
        assert_eq!(y, 0.0, "all 5 sections should share row y=0");
        assert!(
            x >= prev_right + 63.9,
            "section {sec_id} at x={x} overlapped previous right={prev_right}"
        );
        prev_right = x + w;
    }
}
