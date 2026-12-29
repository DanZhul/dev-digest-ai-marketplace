# Releasing and rolling back

## Plugins

Users receive a plugin update only when its computed version changes, so every release needs a new version. Keep `version` only in the plugin's `plugin.json`, never in `marketplace.json`.

New users always install the files currently on `main`, even if they are not released yet. Release soon after merging a plugin change.

Describe every change in the plugin's `CHANGELOG.md` under `## Unreleased`. The release script replaces that heading with the version and date, and stops if the changelog says nothing about the release.

Release a plugin's dependencies before the plugin itself. The order is in [dependency-graph.md](dependency-graph.md).

Commit and push your changes to `main` first. Then run:

```bash
# Preview, then release. The bump is patch, minor, major, or an exact version.
node scripts/plugin-release.mjs release my-plugin minor --dry-run
node scripts/plugin-release.mjs release my-plugin minor --push

# First release: tag the version that is already in plugin.json.
node scripts/plugin-release.mjs release my-plugin 0.1.0 --push
```

To roll back, name the release whose files you want back:

```bash
node scripts/plugin-release.mjs rollback my-plugin 1.2.0 --push
```

If the latest release is `1.3.0`, this publishes the files of `1.2.0` as `1.3.1`. The number goes up so that version history, tags, and dependency ranges stay consistent. Published tags are never moved or deleted. `CHANGELOG.md` is not rolled back: it keeps its history and gets a new entry.

The script needs Git, Node.js 22 or later, and the `claude` command. It stops if the working tree is not clean, `main` is behind `origin/main`, or validation fails. Without `--push`, the commit and tag stay on your machine.

A rollback does not:

- Reach users immediately. They receive it through `claude plugin update <plugin>@<marketplace>` or auto-update.
- Restore the plugin's `marketplace.json` entry or files that it links to outside its directory.
- Undo what the plugin already did on a user's machine.
- Remove a leaked secret. Revoke the secret itself.

Run the script's tests with `node --test scripts/plugin-release.test.mjs`.
