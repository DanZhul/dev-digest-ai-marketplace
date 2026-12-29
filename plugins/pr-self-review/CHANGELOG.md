# Changelog: pr-self-review

Every release of this plugin, newest first. Versions follow [Semantic Versioning](https://semver.org).

## 1.0.0 - 2026-12-29

First release, planned as 1.0.0.

- Add the `pr-self-review` skill, whose verdict is computed by a script.
- Add a hook that refuses `gh pr create` and `gh pr merge` without a passing verdict. It is off until a repository sets `"gate": true` in `.claude/pr-self-review.json`.
- Depend on `engineering-paved-path` `^1.0.0`.
