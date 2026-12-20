use super::*;
use std::collections::BTreeSet;

#[test]
fn catalog_packages_have_supported_components_and_progressive_resources() {
    let mut plugin_names = BTreeSet::new();
    let mut plugin_ids = BTreeSet::new();
    let mut skill_names = BTreeSet::new();
    for package in PACKAGES {
        assert!(plugin_names.insert(package.name));
        assert!(plugin_ids.insert(package.id));
        let directory = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../resources/agent-plugins")
            .join(package.name);
        let files =
            super::super::sources::directory_files(&directory, &CancellationToken::new()).unwrap();
        let inspected =
            super::super::super::plugin_packages::inspect(&files, content::files_digest(&files))
                .unwrap();
        assert_eq!(inspected.inspection.manifest.name, package.name);
        assert!(
            !inspected.skills.is_empty(),
            "{}: has no skills",
            package.name
        );
        // Bundled plugins must deliver multi-capability domain value (either a multi-skill suite
        // or bundled connector/tool integrations) rather than wrapping a single standalone skill.
        assert!(
            inspected.skills.len() >= 2 || !inspected.inspection.connectors.is_empty(),
            "{}: bundled plugin must ship multiple skills or connector capabilities",
            package.name
        );
        assert!(
            inspected
                .inspection
                .components
                .iter()
                .all(|component| component.supported),
            "{}: {:?}",
            package.name,
            inspected.inspection.components
        );
        for component in inspected
            .inspection
            .components
            .iter()
            .filter(|component| component.kind == "skill")
        {
            assert!(
                component
                    .description
                    .as_deref()
                    .is_some_and(|description| !description.trim().is_empty()),
                "{}: skill component {} is missing description",
                package.name,
                component.name
            );
        }
        for skill in inspected.skills {
            assert!(skill_names.insert(skill.name.clone()));
            assert!(skill.unsupported_requirements.is_empty());
            let prefix = format!("skills/{}/", skill.name);
            let paths: Vec<_> = files
                .keys()
                .filter_map(|path| path.strip_prefix(&prefix))
                .collect();
            assert!(paths.iter().any(|path| path.starts_with("references/")));
            assert!(paths.iter().any(|path| path.starts_with("templates/")));
            let markdown = std::str::from_utf8(&files[&format!("{prefix}SKILL.md")]).unwrap();
            for path in paths {
                if path == "SKILL.md" {
                    continue;
                }
                assert!(
                    markdown.contains(path),
                    "{}: {} is undiscoverable",
                    skill.name,
                    path
                );
            }
        }
    }
    assert!(skill_names.len() >= PACKAGES.len());
}

#[test]
fn bundled_publication_cannot_impersonate_another_package_or_publisher() {
    let release = &marketplace().releases[0];
    let mut publication = PluginPublication {
        marketplace_id: MARKETPLACE_ID.into(),
        publisher_id: release.publisher_id.clone(),
        plugin_name: release.name.clone(),
    };
    assert!(require_publication(&publication, &release.source).is_ok());
    publication.publisher_id = "other".into();
    assert!(require_publication(&publication, &release.source).is_err());
    publication.publisher_id = release.publisher_id.clone();
    assert!(require_publication(
        &publication,
        &PluginSource::Bundled {
            name: "other-plugin".into()
        }
    )
    .is_err());
}
