# sdd-engineering

Spec-driven development for Claude Code. You agree on **what** to build in a spec
and on **how** in a plan. Agents then build it, review it and check every promise
against the code.

## Install

```bash
claude plugin install sdd-engineering@dev-digest-ai
```

This also installs the four plugins it depends on:

| Plugin | What this workflow uses it for |
|---|---|
| [`engineering-paved-path`](../engineering-paved-path/README.md) | Skills that the planner names and the implementer loads |
| [`research-tools`](../research-tools/README.md) | `researcher`, which finds facts for the spec and the plan |
| [`architecture-review`](../architecture-review/README.md) | `architecture-reviewer`, which checks the structure of the finished code |
| [`security-review`](../security-review/README.md) | `security-reviewer`, which checks how the code handles untrusted input and secrets |

Start a new session after installing.

## How it works

```mermaid
flowchart TD
    I([Rough idea]) --> BS[brainstorm]
    BS -- option you pick --> SC[spec-creator]
    R([Feature request]) --> SC
    RES[research-tools:researcher] -. facts .-> SC
    RES -. facts .-> IP
    SC --> A1{You approve the spec}
    A1 --> IP[implementation-planner]
    IP --> A2{You approve the plan}
    A2 --> RP[["/sdd-engineering:run-plan"]]
    subgraph run [run-plan drives these steps]
        TW[test-writer<br/>tests first, optional] --> IM
        IM[implementer<br/>one per lane] --> PV[plan-verifier<br/>is everything built?]
        PV -- gaps --> IM
        PV --> RV[architecture-review:architecture-reviewer<br/>security-review:security-reviewer]
        RV -- critical findings --> IM
        RV --> DW[doc-writer]
        DW --> FV[plan-verifier<br/>final matrix]
    end
    RP --> TW
    FV --> WR[["workflow-retro"]]
    SK[engineering-paved-path skills] -. loaded per step .-> IM
    SK -. rules .-> RV
```

In short: spec → plan → implement → review → document → verify → retro. The verifier
also runs once before the review, so nobody reviews code that still misses a step.
The plan decides whether tests come first and which reviews and documents are needed.

You make two decisions that nothing can skip: approving the spec and approving the
plan. `run-plan` refuses a draft.

## Who does what

| Part | Type | Reads | Produces |
|---|---|---|---|
| `brainstorm` | agent | A rough idea, the code | 2–3 options, a recommendation and a change request |
| `spec-creator` | agent | Your request, a design, the code | `docs/specs/<feature>.md` with testable criteria |
| `implementation-planner` | agent | The approved spec, the code | `docs/plans/<feature>.md` with steps and checks |
| `run-plan` | skill | The approved plan | Starts the agents in order and reports to you |
| `test-writer` | agent | Plan steps, a spec or files | Tests and a Test Report; never production code |
| `implementer` | agent | The plan, or named steps | Code, tests and an Implementation Report |
| `plan-verifier` | agent | The plan, the spec, the code | A status with evidence for every item, and gaps |
| `doc-writer` | agent | The plan and the code | Markdown docs and decision records |
| `workflow-retro` | skill | Session logs on your computer | Tokens, cost and three actions; a row in `docs/retros/ledger.md` |

## Agents on their own

Three agents are useful outside the full workflow too:

```text
Use sdd-engineering:brainstorm: customers lose their cart when they switch devices.
```

```text
Use sdd-engineering:test-writer to cover src/billing/invoice.ts. Totals are rounded per line.
```

```text
Use sdd-engineering:doc-writer to document the webhook retry flow.
```

`test-writer` covers existing code by default. Add "mode tdd" to get failing tests before
the code. If a test shows that the code is wrong, it reports a suspected bug and does not
change the code.

## Full example

**1. Write the spec.** Start the agent as the main session, so that it can ask you
questions:

```bash
claude --agent sdd-engineering:spec-creator
```

```text
Users should be able to export their orders to CSV. Design: designs/export.png
```

It reads the code, asks about the open points, and writes
`docs/specs/orders-export.md`. Each criterion can be tested:

```markdown
- AC-3 IF the user has no orders, THEN the orders page SHALL disable the Export button.
  Verify: component — render with an empty list; assert the button is disabled.
```

Say "I approve the spec" when it is right.

**2. Write the plan.**

```bash
claude --agent sdd-engineering:implementation-planner
```

```text
Plan docs/specs/orders-export.md
```

It first reports gaps and conflicts with the code, and asks how to run the plan:

| Mode | How it runs | Choose it when |
|---|---|---|
| `single-agent` | One implementer builds every step in order | The change is small or in one package |
| `multi-agent` | One implementer per lane, in parallel | Independent packages change; it uses more tokens |

Read `docs/plans/orders-export.md`, then say "I approve the plan".

**3. Run it** in a new, ordinary session:

```text
/sdd-engineering:run-plan docs/plans/orders-export.md concurrency=2
```

| Option | Values | Default |
|---|---|---|
| `concurrency` | How many implementers run at once | Asked; start with 1 or 2 |
| `e2e` | `skip`, `listed` or `all` end-to-end tests | `listed` |

At the end you get the verdicts, a table that links every criterion to its step,
test and commit, and a list of what was not run. Nothing is committed unless you
ask.

**4. Look back.** `run-plan` starts the retro itself. To measure another session:

```text
/sdd-engineering:workflow-retro deep
```

### Small changes

For a clear change of about four files or fewer, skip the spec and ask the planner
directly. For a one-line fix, skip this workflow.

## Set it up for your project

It works without configuration. The agents find your folders, rules and commands
in `CLAUDE.md`, `AGENTS.md`, your docs, scripts and CI. To make this reliable,
write them down in `CLAUDE.md`:

```markdown
## Spec-driven development
- Specs: `docs/specs/`, template `docs/specs/_template.md`
- Plans: `docs/plans/`
- Type check: `pnpm typecheck` · Tests: `pnpm test` · One test: `pnpm vitest run <file>`
- Architecture rules: `docs/architecture.md`
```

You can also give a path in the request, for example "write the spec to
`product/specs/`". The order is: your request, then `CLAUDE.md`, then the default.

## Good to know

- **Before the pull request.** `run-plan` does not open one. For a last check of the whole
  branch, install [`pr-self-review`](../pr-self-review/README.md).
- **Limits.** Agents that only read have no tools for editing files. Other limits,
  such as "write only specs" or "use Bash only to read", are instructions, not a
  technical block. Your Claude Code permissions still apply.
- **Models.** `brainstorm`, `spec-creator`, `implementation-planner` and the security
  reviewer use Opus; the others use Sonnet.
- **Retro data.** `workflow-retro` needs Node.js 18 or later. Its script
  reads the logs in `~/.claude/projects/` and sends nothing over the network;
  Claude reads the summary it prints.
- **Stacks.** The workflow fits any language. The skills are for TypeScript; for
  other stacks the plan quotes your project's rules instead.

## Problems

| Problem | What to do |
|---|---|
| An agent or skill is not found | Use its full name, and check that all five plugins are enabled in `/plugin` |
| The plugin is disabled because of a dependency | Run `claude plugin update` for the plugin it names |
| `run-plan` refuses to start | Approve the plan and the spec; the header must say `Status: approved` |
| The agent returns questions instead of a spec or plan | It ran as a subagent. Answer in the chat, or start it with `claude --agent` |

Releases are in [CHANGELOG.md](CHANGELOG.md). To check the plugin itself, see
[evals](evals/README.md).
