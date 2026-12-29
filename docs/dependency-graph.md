# Plugin dependency graph

Six plugins. An arrow means "depends on".

```mermaid
flowchart TD
    SDD["<b>sdd-engineering</b><br/>agents: brainstorm, spec-creator, implementation-planner,<br/>test-writer, implementer, plan-verifier, doc-writer<br/>skills: run-plan, workflow-retro"]
    AR["<b>architecture-review</b><br/>agent: architecture-reviewer"]
    SR["<b>security-review</b><br/>agent: security-reviewer"]
    PR["<b>pr-self-review</b><br/>skill: pr-self-review<br/>hook: gate for gh pr create and merge"]
    RT["<b>research-tools</b><br/>agent: researcher"]
    EPP["<b>engineering-paved-path</b><br/>15 skills: React, Next.js, Fastify, data,<br/>architecture, testing, security, dependencies, lessons"]

    SDD -- "^1.0.0" --> AR
    SDD -- "^1.0.0" --> SR
    SDD -- "^1.0.0" --> RT
    SDD -- "^1.0.0" --> EPP
    AR -- "^1.0.0" --> EPP
    SR -- "^1.0.0" --> EPP
    PR -- "^1.0.0" --> EPP
```

Claude Code installs dependencies automatically.

| Plugin | Declares | Why |
|---|---|---|
| `engineering-paved-path` | nothing | The shared base: skills only |
| `research-tools` | nothing | The researcher uses no skills |
| `architecture-review` | `engineering-paved-path` | The reviewer loads architecture, framework and database skills |
| `security-review` | `engineering-paved-path` | The reviewer loads the `security` skill |
| `pr-self-review` | `engineering-paved-path` | Its routing sends each changed file to one of the skills |
| `sdd-engineering` | all except `pr-self-review` | The planner names and the implementer loads skills; `spec-creator` and `implementation-planner` start `researcher`; `run-plan` starts both reviewers |

## Who uses what

```mermaid
flowchart LR
    subgraph sdd [sdd-engineering]
        BS[brainstorm]
        SC[spec-creator]
        IP[implementation-planner]
        TW[test-writer]
        IM[implementer]
        DW[doc-writer]
        RP[run-plan]
        PV[plan-verifier]
        WR[workflow-retro]
    end
    RES[research-tools:researcher]
    REV[architecture-review:architecture-reviewer]
    SEC[security-review:security-reviewer]
    PRS[pr-self-review:pr-self-review]
    SK["engineering-paved-path:*"]

    BS --> SC
    SC --> RES
    IP --> RES
    SC --> SK
    IP --> SK
    IM --> SK
    TW --> SK
    DW --> SK
    REV --> SK
    SEC --> SK
    PRS --> SK
    RP --> SK
    RP --> TW
    RP --> IM
    RP --> PV
    RP --> REV
    RP --> SEC
    RP --> DW
    RP --> WR
```

## Rules

- A shared skill lives once, in `engineering-paved-path`. Do not copy it into
  another plugin.
- When a plugin uses a part of another plugin, it declares that plugin in
  `dependencies`, even if another dependency already brings it in.
- Refer to parts of another plugin by full name, such as
  `engineering-paved-path:zod`.
- CI checks that every such name exists and that the declared dependencies match
  the plugins that are really used.
- Dependencies never point back: a reusable plugin does not know about
  `sdd-engineering`.
- Agents and skills name no particular repository, its folders or its packages.
  They take paths as inputs with a default, or find them in the project. CI
  rejects mentions of Dev Digest in them.

## Release order

A version range is resolved through release tags, so release the dependencies
first: `engineering-paved-path`, `research-tools`, `architecture-review`,
`security-review`, then `sdd-engineering`. `pr-self-review` can follow
`engineering-paved-path` at any time. See [releasing.md](releasing.md).
