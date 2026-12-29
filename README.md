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

### Turn on automatic updates

Automatic updates are off by default for this marketplace. Until you turn them on, your plugins stay at the version you installed. Use one of these ways:

- **In Claude Code:** run `/plugin`, open **Marketplaces**, select **dev-digest-ai**, and turn on auto-update.
- **In a file:** add this to `~/.claude/settings.json`. If the file already has `extraKnownMarketplaces`, add only the `dev-digest-ai` entry to it.

```json
{
  "extraKnownMarketplaces": {
    "dev-digest-ai": {
      "source": {
        "source": "github",
        "repo": "DanZhul/dev-digest-ai-marketplace"
      },
      "autoUpdate": true
    }
  }
}
```

Claude Code then checks for updates in each session, within about 10 minutes of your first message. A new version loads the next time you start Claude Code, or right away with `/reload-plugins`.

To update by hand instead:

```bash
claude plugin marketplace update dev-digest-ai
claude plugin update <plugin>@dev-digest-ai
```

## Plugins

| Plugin | What it gives you | Depends on |
|---|---|---|
| [`sdd-engineering`](plugins/sdd-engineering/README.md) | Spec-driven development: idea, spec, plan, build, review, docs, verify, retro | `architecture-review`, `security-review`, `research-tools`, `engineering-paved-path` |
| [`architecture-review`](plugins/architecture-review/README.md) | An agent that checks a change for architecture problems | `engineering-paved-path` |
| [`security-review`](plugins/security-review/README.md) | An agent that checks a change for security problems | `engineering-paved-path` |
| [`research-tools`](plugins/research-tools/README.md) | An agent that answers one question with evidence | — |
| [`engineering-paved-path`](plugins/engineering-paved-path/README.md) | 15 skills for React, Next.js, Fastify, data, architecture, testing, security, dependencies and lessons learned | — |
| [`pr-self-review`](plugins/pr-self-review/README.md) | A review before you open a pull request, with an optional gate for `gh pr create` | `engineering-paved-path` |

Dependencies are installed automatically. See the [dependency graph](docs/dependency-graph.md).

## Contribute

- Put each plugin in `plugins/<name>/` and list it in `.claude-plugin/marketplace.json`.
- Give each plugin a `README.md` and a `CHANGELOG.md`.
- Put a shared skill in `engineering-paved-path` and declare the dependency. Do not use symbolic links: the strict validation in CI and in the release script rejects them.
- Keep agents and skills free of project names and fixed paths, so that they work in any repository.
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
