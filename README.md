# Dev Digest marketplace

A private marketplace of Claude Code plugins for the Dev Digest team.

**Find a plugin:** <https://danzhul.github.io/dev-digest-ai-catalog/>. The catalog opens with the team token from the password manager.

## Install a plugin

You need to be a collaborator on this repository, and Git on your computer must be able to read it. With the [GitHub CLI](https://cli.github.com):

```bash
gh auth login
gh auth setup-git
```

Add the marketplace once, then install any plugin from it:

```bash
claude plugin marketplace add DanZhul/dev-digest-ai-marketplace
claude plugin install <plugin>@dev-digest-ai
```

Auto-update is off by default for this marketplace. Turn it on in Claude Code under `/plugin` → **Marketplaces**, or update by hand:

```bash
claude plugin marketplace update dev-digest-ai
claude plugin update <plugin>@dev-digest-ai
```

## Contribute

- Put each plugin in `plugins/<name>/` and list it in `.claude-plugin/marketplace.json`.
- Copy shared files into each plugin instead of using symbolic links: the strict validation in CI and in the release script rejects links.
- Write everything in English. CI rejects Cyrillic text.
- Never commit secrets. The catalog hides `env` and `headers` values in JSON configuration, but it indexes all other text as it is.
- Release and roll back plugins as described in [docs/releasing.md](docs/releasing.md).

Every push to `main` rebuilds the catalog. The result is `catalog.json` in the `catalog-data` branch, built by [tools/catalog](tools/catalog).

## Team token (for the owner)

The catalog site reads this repository with one read-only token shared by the team.

1. Open <https://github.com/settings/personal-access-tokens/new>.
2. Set the expiration to 90 days.
3. Under **Repository access**, choose **Only select repositories** and pick only `dev-digest-ai-marketplace`.
4. Under **Permissions**, add **Contents: Read-only**. Add nothing else except **Metadata**, which GitHub includes itself.
5. Share the token through the team password manager. Never send it in a chat, a README, or a link.

The token can read this whole repository, including its history. Replace it when someone leaves the team, when it expires, or when you suspect a leak: delete the old token on GitHub, create a new one, and update the password manager. Everyone then connects again.
