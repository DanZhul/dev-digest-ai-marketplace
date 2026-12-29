---
name: dependency-checker
description: "Use when the user asks to audit dependencies, check package or bundle size, find unused, duplicate or circular dependencies, review coupling between packages, or asks 'what depends on X' or for a dependency report, map or graph. For JavaScript and TypeScript repositories, single-package or multi-package. Reports only; changes nothing."
---

# Dependency checker

Audit dependencies at two levels and report a graph, sizes and prioritised findings:

- **external** — npm packages in each `package.json`;
- **internal** — imports from one package or module of the repository into another.

Keep the two apart in the graph and in the size table. Run all four steps and give all five
output sections: a graph without priorities, or findings without a severity, is incomplete.
For a narrow question ("what depends on X?"), answer only that, with the evidence.

This is a read-only audit. Do not install, remove or upgrade anything.

## Step 1 — Discover

**Scope.** List the packages: every tracked `package.json`
(`git ls-files 'package.json' '**/package.json'`), and the package manager from the lock file.
In a repository with one package, use its top-level source folders as the units of the internal
analysis.

**External, per package.** Read `dependencies` and `devDependencies` with versions. Flag a
package that several manifests declare with different major versions (version drift).

**Internal.** Find how packages reach each other: `workspace:` entries, `file:` links,
`paths` in `tsconfig.json`, and relative imports that leave the package. Grep the source for
them. Record each edge as importer → imported, and count the imports to show how strong the
coupling is. If the project has an import checker, such as dependency-cruiser or madge, run its
existing script instead of tracing cycles by hand.

**Unused.** Before you call a package unused, search the whole package, not only `src/`: config
files, `scripts` in `package.json`, CLI binaries, type packages (`@types/x` serves `x`), peer
dependencies and dynamic imports. If any doubt is left, write "possibly unused".

Development tools (test runner, linter, compiler, formatter) are not architectural
dependencies: leave them out of the graph.

## Step 2 — Graph

One Mermaid `flowchart LR`; the `mermaid-diagram` skill has the syntax.

- One node per package or module in scope.
- An edge per internal dependency, labelled with how it is reached.
- An external package only when it is large (over 5 MB installed) or used by two or more
  packages: one shared node with an edge from each consumer.
- Direct imports only, no transitive ones.

```mermaid
flowchart LR
  web["web (apps/web)"]
  api["api (apps/api)"]
  contracts["contracts (packages/contracts)"]
  zod(["zod (external, 3 packages)"])

  web -->|"workspace, 14 imports"| contracts
  api -->|"workspace, 22 imports"| contracts
  web --> zod
  api --> zod
  contracts --> zod
```

Above about 20 nodes, collapse leaf nodes with one edge and say what you collapsed.

## Step 3 — Sizes

Installed size of the heaviest **direct** dependencies of each package, largest first:

```bash
du -shL <package>/node_modules/<dependency>
```

`-L` follows the links that pnpm and workspaces create. With hoisting, look in the root
`node_modules` too. When nothing is installed, write "not installed" instead of guessing.

| Dependency | Version | Installed size | Used by | Dev only? |
|---|---|---|---|---|
| `next` | 15.x | 120M | `apps/web/src/app/**` | no |

Add the total per package, and the largest dependency in the repository. With pnpm, packages
share files, so do not add the totals up. Installed size is not bundle size: when the user asks
about the bundle, use the project's bundle analyser or say that you did not measure it.

## Step 4 — Findings

Each finding gets exactly one tier:

| Tier | Criteria |
|---|---|
| **P0 — fix soon** | A circular dependency between packages; an import of another package's internals past its public entry; a known critical vulnerability, only if you ran the audit command of the package manager |
| **P1 — should address** | Version drift across major versions; a heavy dependency (over 20 MB) used for a small part of what it does; an unused dependency |
| **P2 — worth considering** | Two packages that solve the same problem; a runtime dependency that only tooling uses, or the reverse |
| **Info** | Worth knowing, nothing to do |

For each: the packages and files, why it matters, and one concrete action, such as "replace X
with Y" or "remove Z from `apps/api/package.json`". "Consider optimising dependencies" is not an
action. The project's documented rules win: an intentional exception is Info.

An audit command sends the dependency list to the package registry. Run it only when the user
asks about vulnerabilities; otherwise say that you did not check them.

## Report

In this order, with "none found" for an empty section:

1. **Scope** — packages analysed, and those skipped with the reason
2. **Dependency graph**
3. **Size breakdown** — tables, totals, the largest dependency
4. **Findings and priorities** — P0 → P1 → P2 → Info
5. **Summary** — 3–5 things to do today, by tier

Removing a package or forcing a version is a recommendation for the user to confirm.
