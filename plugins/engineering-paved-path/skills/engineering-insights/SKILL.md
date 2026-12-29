---
name: engineering-insights
description: Use at the end of a task or session, or the moment something non-obvious happens - a dead end, a surprising root cause, a library or tool quirk, a decision with a reason, an error seen twice - and when the user says "wrap up", "save what we learned" or "note this". Records the lesson in the INSIGHTS.md of the module the task touched, or in the lessons-learned file the project already has.
---

# Engineering insights

Append what this session learned to the lessons file of the module it touched, so that
the next session there starts with it. Read that file before working in the module;
write to it here.

## Steps

1. **Find the file.** If the project's `CLAUDE.md`, `AGENTS.md` or docs name a
   lessons-learned file, or one exists, use it and keep its format. Otherwise it is
   `INSIGHTS.md` in the module: the nearest ancestor of the touched files that has a
   package manifest (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml` or similar),
   else the repository root. A task that touched several modules writes to each one's file.
2. **Create if missing.** Create `<module>/INSIGHTS.md` from
   [`template.md`](template.md), keeping every section heading and replacing `<module>` in
   the title with the folder name. Nothing loads this file by itself: when you create the
   first one, tell the user and suggest a line for `CLAUDE.md`, such as
   "Read `<module>/INSIGHTS.md` before working in `<module>`".
3. **Filter.** If it would be obvious to anyone reading the code, do not write it. Skip
   trivial edits. Recording nothing is a valid result.
4. **Write it actionable cold.** A reader with no context must know what to do without
   re-investigating: what happens, where, and what to do instead.
   `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`
   The path is relative to the repository root; open the file and check the line.
5. **Append only.** Add the entry at the end of one section, after any existing entries.
   Pick the first that fits: a failed approach → What Doesn't Work; an error seen more than
   once → Recurring Errors & Fixes; a choice with its reason → Decisions; a dependency quirk
   → Tool & Library Notes; a convention → Codebase Patterns; otherwise What Works. Never
   rewrite, reorder or delete existing entries; to correct one, append a new dated entry
   that names it. Do not repeat an entry that is already there, and never record secrets.
6. **Leave Key Facts to people.** That first section holds the curated, lasting facts about
   the module and is the only part that is edited in place. Do not change it on your own. If
   a lesson has become a lasting fact, say so in your report; add it there only when the user
   asks, as `### YYYY-MM-DD — short title` with **What happened**, **Why** and **Rule**.
7. **On wrap-up,** also append one dated line to `Session Notes` in each file that received
   an entry, then tell the user which file received which entries.

## Example

Bad: "Promises can be tricky." / "Be careful with async."
Good: "`Promise.all()` on the ingest pipeline times out after 30 items — in this module use
`Promise.allSettled()` in batches of 10."
