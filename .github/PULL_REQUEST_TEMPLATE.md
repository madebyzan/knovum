<!--
PR title must follow Conventional Commits, e.g.:
  feat(canvas): support native wikilink navigation
  fix(search): preserve filters after reload
  docs: clarify local model setup
-->

## Summary

Describe the problem and the behavior, user experience, or internal contract changed.

## Release notes

<!--
Write one or more user-facing bullets in Zed style (start with Added, Improved, Reduced, Changed, Removed, Updated, or Fixed),
or write `N/A` for internal-only changes. Prefix feature bullets with an area tag:
  - [Spaces & Canvas] Added ...
  - [AI & Agents] Improved ...
  - [Local Access & Connectors] Added ...
  - [Editor & Reading] Improved ...
  - [Media & Speech] Improved ...
  - [macOS & Windows] Improved ...
  - [Bug Fix] Fixed ...
  - [Security] Updated ...
-->

N/A

## Related issue

Closes #

## Change type

- [ ] Feature
- [ ] Bug fix
- [ ] Refactor
- [ ] Documentation
- [ ] Build, CI, or dependency maintenance
- [ ] Security

<details>
<summary>Design and dependency notes (expand for architecture changes or new dependencies)</summary>

- Capability and requirements:
- Maintained GitHub and ecosystem candidates checked:
- Selected option and rationale; rejected options and unmet requirements:
- Security, data-boundary, and Tauri capability impact:
- Why custom code is necessary, if applicable:

</details>

## Verification

List the exact commands or CI checks run and their outcomes. Include relevant platform evidence and any checks that could not be run locally.

## Risk and compatibility

Describe migration, data, compatibility, performance, or rollout risks. Write "None known" when there are no material risks.

## Author checklist

- [ ] The change is focused and follows `AGENTS.md`.
- [ ] Tests cover the changed behavior, or the reason no test was added is explained.
- [ ] Documentation and generated contracts are updated where required.
- [ ] Shipped database migrations were not modified or removed.
- [ ] No secrets, credentials, or private user data are included.
- [ ] Security-sensitive changes and limitations are called out above.
