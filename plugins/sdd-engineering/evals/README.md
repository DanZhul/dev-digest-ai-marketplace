# Evals

`namespaces.mjs` checks that every agent and skill of this plugin and of its four
dependencies is available under its full name, such as
`research-tools:researcher`. Run it from a clone of the marketplace, before a
release and after you rename a skill, an agent or a plugin:

```bash
node plugins/sdd-engineering/evals/namespaces.mjs
```

It starts one short Claude session on your account.

`claude plugin eval` does not work for this check: it loads one plugin without its
dependencies, and Claude Code then disables `sdd-engineering`.
