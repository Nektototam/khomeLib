# Project Instructions for AI Agents

<!-- bd-doctor-divergence: ok -->

This file provides instructions and context for AI coding agents working on this project.

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:ca08a54f -->
## Process Model (Tiered + Minimal Beads)

This project follows a pragmatic tiered process for a solo developer working with an AI agent. See the full description in `docs/process.md`.

### Key Points for Agents
- Use **Tier 0 / Tier 1 / Tier 2** thinking (defined in `docs/process.md`).
- Full SDD (`spec.md` + `plan.md` + research) is primarily for **Tier 2** (guiding/architectural/pivot work).
- **Beads (bd)** is used in minimalist form:
  - Mainly for Tier 1 and Tier 2 work.
  - `no-db: true` — `.beads/issues.jsonl` is the source of truth.
  - `bd dolt push` is **optional** (do it only when it succeeds cleanly; do not let Dolt issues block progress).
  - For small/Tier 0 work, commit messages, short notes, or lightweight plans are acceptable. The old "bd for literally everything, no markdown TODOs" rule is relaxed.
- `bd prime` at the start of a session is still useful for context.
- `bd remember` is encouraged for important persistent insights.
- Strong quality gates and "never leave work un-pushed" remain non-negotiable.

## Session Completion (Lightened Protocol)

**When ending a work session**, complete the following. Work is NOT complete until `git push` succeeds.

**RECOMMENDED WORKFLOW:**

1. **File issues / notes for remaining work** — Use beads for Tier 1/2 items. For smaller work, a short note or updated plan is fine. See `docs/process.md` for tiers.
2. **Run quality gates** (if code changed) — Tests, linters, builds.
3. **Update tracking** — Close or advance relevant beads items (Tier 1/2) or update docs.
4. **PUSH TO REMOTE** — This is MANDATORY:
   ```bash
   git pull --rebase
   git push
   git status  # MUST show "up to date with origin"
   ```
   `bd dolt push` is optional and only recommended when actively using beads for the current work.
5. **Clean up** — Clear stashes if any.
6. **Verify** — All changes committed AND pushed.
7. **Hand off** — Leave clear context (updated specs/plans, beads notes, or a short session summary).

**CRITICAL RULES:**
- Work is NOT complete until `git push` succeeds.
- NEVER stop before pushing — that leaves work stranded locally.
- NEVER say "ready to push when you are" — YOU must push.
- If push fails, resolve and retry until it succeeds.
- Prefer the tiered model in `docs/process.md` over rigid ceremony.

<!-- END BEADS INTEGRATION (lightened for solo + AI) -->


## Build & Test

_Add your build and test commands here_

```bash
# Example:
# npm install
# npm test
```

## Architecture Overview

_Add a brief overview of your project architecture_

## Conventions & Patterns

_Add your project-specific conventions here_
