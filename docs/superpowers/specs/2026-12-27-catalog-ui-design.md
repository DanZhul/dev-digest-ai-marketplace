# Marketplace catalog on GitHub Pages: design

Date: 2026-12-27
Status: approved by the owner on 2026-12-27. Later the same day the owner asked for all materials to be in English and for release and rollback scripts; sections 6 to 9 reflect that.

**[proposal]** marks a decision made by the author of this document. It was approved with the document but not discussed separately.

## 1. Why

A team member describes a need in English ("I need a skill for code review") and learns within a minute whether the marketplace has it, what it does, and how to install it.

## 2. Goals and scope

**Goals**

- English keyword search across all text content of the repository.
- Results shown as artifact cards.
- Installation without reading documentation: the command is copied from the card.
- Content is available only to the team: people who have the catalog access token.

**Not in the first version**

- Plugin bundles with a generated `settings.json`, a changelog feed or RSS, search from Claude Code, semantic search (embeddings).
- Ratings, install counters, AI chat, analytics.
- Editing content through the site.
- Non-English queries, translation, and a synonym dictionary (owner's decision: English queries only).

**Failure, even if everything works technically**

- Artifact names, descriptions, or content reach the public site or a public repository.
- A colleague cannot connect without help.

## 3. Constraints

- GitHub Pages serves static files only, and the site is public. Private sites require an organization on Enterprise Cloud.
- Pages from a private repository requires a paid plan. From a public repository it is free.
- There is no "Sign in with GitHub" button: exchanging the code for a token does not support browser requests (CORS) without a server in between.
- The GitHub REST API accepts browser requests with an `Authorization` header (verified).
- The Contents API returns files up to 100 MB in raw format.
- Fine-grained tokens do not support repositories where the person is only an invited collaborator. A classic token with the `repo` scope opens all of the person's private repositories, including for writing.
- In a private repository of a personal account, a collaborator always has write access.

## 4. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. Cloudflare Pages + Access | Simplest sign-in, but not GitHub Pages, and a separate access list | Recommended, not chosen |
| **B. GitHub Pages + token** | Stays on GitHub Pages, but access depends on a token in the browser | **Chosen by the owner** |
| C. Local catalog | No hosting or tokens, but no shared link | Not chosen |
| Publish only names and descriptions | No content search, and internal names become public | Rejected |

## 5. Architecture

```
Private marketplace repository               Public shell repository
┌──────────────────────────────────┐         ┌──────────────────────────┐
│ plugins/, .claude-plugin/, docs  │         │ UI code, no data         │
│   │ push to main                 │         │   │ GitHub Actions       │
│   ▼ GitHub Actions: indexer      │         │   ▼                      │
│ catalog-data branch: catalog.json│         │ GitHub Pages             │
└───────────────┬──────────────────┘         └────────────┬─────────────┘
                │     GitHub API + read-only token        │
                └──────────────► Browser ◄────────────────┘
```

### 5.1. Owner and access token

Owner's decision: both repositories stay in the personal account `DanZhul`, without an organization.

Colleagues therefore cannot create their own tokens limited to this repository (see section 3). Instead (confirmed by the owner):

- The owner creates **one fine-grained token for the team**: the marketplace repository only, Contents: Read-only, 90-day expiry.
- The token is shared through the team's password manager, never through chat, a README, or a link.
- The token can read the whole marketplace repository, including its history, and nothing else private.
- When someone leaves the team, the token expires, or a leak is suspected, the owner deletes it and distributes a new one. Everyone reconnects.
- To GitHub, all users look like the owner, and they share one rate limit.

Rejected: a classic token per colleague, because it opens all of their private repositories for writing and would be stored in the browser.

The token is enough to view the catalog. To install plugins, open code links, or create issues, a colleague must also be a collaborator on the repository.

### 5.2. Indexer (private repository)

- Runs on every push to `main` and manually.
- Reads `marketplace.json`, manifests, components, and the remaining text files.
- Respects custom component paths set in `plugin.json`.
- Writes `catalog.json` to the `catalog-data` branch, which always holds a single commit so that history does not grow.
- Skips `.git`, binary files, dependencies, lock files, its own code and test data, and files over 200 KB. The number of skipped large files is logged. **[proposal]**
- A broken artifact does not stop the build: it is indexed with whatever data is available and marked in `warnings`. An invalid `marketplace.json` stops the build, and the previous index stays live.
- In JSON configuration (MCP, hooks, manifests), replaces literal environment variable and header values with `***` before writing the index. References such as `${VAR}` stay. Other files are indexed as they are: the repository must not contain secrets. **[proposal]**
- For plugins with an external source, indexes only the `marketplace.json` data and marks them as external.

### 5.3. The `catalog.json` contract

The only link between the two repositories:

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-27T12:00:00Z",
  "commit": "<sha>",
  "marketplace": { "name": "...", "repo": "<owner>/<repo>", "description": "..." },
  "artifacts": [
    {
      "id": "skill:dev-tools/code-review",
      "type": "plugin | skill | agent | command | hook | mcp | document",
      "name": "code-review",
      "displayName": null,
      "description": "...",
      "keywords": [],
      "plugin": "dev-tools",       // null for documents outside plugins
      "version": "1.2.0",          // null when not set
      "path": "plugins/dev-tools/skills/code-review/SKILL.md",
      "body": "<main text, Markdown>",
      "files": [{ "path": "...", "text": "..." }],
      "access": { "hooks": [], "scripts": [], "mcpServers": [], "allowedTools": [], "agentTools": null },
      "external": false,
      "warnings": []
    }
  ]
}
```

For an unknown `schemaVersion`, the app shows "Reload the page or contact the marketplace owner" instead of breaking.

### 5.4. Shell (public repository)

A separate public repository holds the UI code and test data with fictional plugins. Only the owner and name of the private repository are publicly visible, in the configuration. **[proposal]**

The framework, search library, and build tools are left to the builder.

## 6. Behavior

### 6.1. Connecting

```
┌ Connect to the marketplace ────────────────┐
│ Paste the team token                       │
│ [______________________________________]   │
│ Find it in the team password manager or    │
│ ask the marketplace owner.                 │
│ [✓] Remember on this device                │
│                              [Connect]     │
└────────────────────────────────────────────┘
```

- "Remember" on: the token is kept in `localStorage`. Off: in `sessionStorage`.
- The header always has "Disconnect", which deletes the token.
- A link opened before connecting works after connecting.

| Situation | What the user sees |
|---|---|
| Token invalid or expired | "This token no longer works. Get a new one from the owner." and the connect form |
| No access to the repository | "This token cannot access <repo>" and what to check |
| Access works, but there is no index | "The catalog has not been built yet" |
| Rate limit | The time when they can retry |
| No network | "No connection" and a retry button |

GitHub returns 404 both for missing access and for a missing file. The app tells them apart with an extra request to the repository itself.

### 6.2. Search

```
[ I need a skill for code review            ]
 All · Plugins · Skills · Agents · Commands · Hooks · MCP · Documents

┌ SKILL  code-review ───────────────────────┐
│ Reviews a diff for bugs before a PR       │
│ Match: "…review the diff for bugs…"       │
│ in plugin dev-tools · v1.2.0              │
│ [Copy install command]  [Details]         │
└───────────────────────────────────────────┘
```

- Results update while typing.
- Filler words ("I need", "a", "for") are dropped. Type words ("skill", "agent") raise that type in the results but do not hide others. **[proposal]**
- Queries are in English only. The field has the hint "Search in English", and a Cyrillic query shows a reminder. **[proposal]**
- Search ignores case, finds English word forms ("review", "reviewing"), and forgives one typo in long words.
- One matching word is enough, but artifacts that match more words rank higher.
- Field weight: name, keywords, description, main text, supporting files.
- A match in a supporting file shows the artifact that owns the file: the skill first, otherwise the plugin. Files outside plugins appear as "Document".
- An empty query shows all plugins alphabetically.
- The query and filter are kept in the address after `#`, so the link can be shared.

### 6.3. Artifact page

- Name, type, description, version, main text, file list, and a GitHub link.
- For a plugin: its components, with links. For a component: a link to its plugin.
- Example prompts, if the author added an `## Examples` section to the plugin README. **[proposal]**
- Indexer warnings, if any.

### 6.4. Installation

A skill or agent cannot be installed on its own, so the button always copies the command for the plugin and says so:

```
claude plugin marketplace add <owner>/<repo>
claude plugin install <plugin>@<marketplace>
```

The first command is shown separately with a note that it is needed once. Documents have no install button.

### 6.5. "What it can access"

Shown for every plugin and its components:

- hooks: event and command;
- scripts and executables;
- MCP servers: command or address; for environment variables and headers, names only;
- `allowed-tools` of skills: "Runs without asking";
- `tools` of agents: "Limited to these tools", or "Can use all available tools" when the field is missing.

A note says that this is an automatic list, not a security review. For external plugins: "Unknown. Check the source."

### 6.6. "Can't find it? Suggest it"

A link opens a new issue in the private repository with the query filled in. It appears below the results and on the empty results screen. The user submits the issue. It requires a GitHub account with access to the repository, which is stated next to the link.

## 7. Security

- Catalog data never reaches the public repository, the shell build, or its logs.
- The token is sent only to `api.github.com`. A Content Security Policy forbids other connections and third-party scripts.
- Markdown from the repository is sanitized of HTML and scripts. External images are not loaded.
- The app does not store the catalog. Disconnecting clears it from memory.
- All `<owner>.github.io/*` sites share browser storage. `danzhul.github.io` already hosts the `projects` site. The risk is limited because both sites belong to the owner and the token can only read one repository. A new site with third-party code on this address requires revisiting this decision. **[proposal]**

## 8. Releases and rollback

| What | Release | Rollback |
|---|---|---|
| Plugin | `scripts/plugin-release.mjs release`: new version, validation, commit, tag `<plugin>--v<version>` | `scripts/plugin-release.mjs rollback`: files of an earlier release published under a new, higher version |
| Index | Automatic on push to `main` | None of its own: it follows `main` |
| Site | Automatic on push to `main` | Manual run of the deploy workflow with an earlier commit, then a revert in `main` |

Published tags are never moved or deleted. Details: `docs/releasing.md`.

## 9. Quality

- All repository materials, descriptions, and the interface are in English. CI rejects Cyrillic text in both repositories.
- Works in current Chrome, Firefox, Safari, and Edge, on a phone, and with the keyboard only.
- Search responds within 100 ms on 500 artifacts. **[proposal]**
- Changes in `main` appear in the catalog within 5 minutes when Actions runs normally. The index date and commit are shown at the bottom of the page.

## 10. Verification

The marketplace is still empty, so development and tests use a fictional marketplace with every artifact type, an external plugin, and a broken `SKILL.md`.

Acceptance criteria:

1. "I need a skill for code review" shows the code review skill first.
2. A word that appears only in a skill's supporting file finds that skill.
3. Without a token, the files loaded by the site contain no artifact names.
4. The team token with Contents: Read-only opens the catalog for a person without a token of their own. A token without access gives a clear message.
5. The copied commands install the plugin on a clean computer of a collaborator with git access to the repository.
6. A script inserted into `SKILL.md` does not run on the page.
7. A search link opens the same results for another connected user.
8. A broken `SKILL.md` does not stop the index build.
9. An environment variable value from the test `.mcp.json` is absent from `catalog.json`.
10. Rolling back a plugin publishes the earlier files under a higher version.

## 11. Left to the builder

Technologies, code structure, visual style, ranking algorithm within section 6.2, test format.
