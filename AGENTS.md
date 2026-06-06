# Agent Instructions

<!-- bd-doctor-divergence: ok -->

This project follows the tiered process described in `docs/process.md` (pragmatic solo + AI model with minimal beads).

## Quick Reference (Beads — used lightly)

```bash
bd ready              # Refresh context
bd show <id>          # View issue
bd update <id> --claim
bd close <id>
bd remember "insight"   # For important persistent knowledge
```

`bd dolt push` is optional. `.beads/issues.jsonl` (with `no-db: true`) is the reliable source of truth.

## Non-Interactive Shell Commands

**ALWAYS use non-interactive flags** with file operations to avoid hanging on confirmation prompts.

Shell commands like `cp`, `mv`, and `rm` may be aliased to include `-i` (interactive) mode on some systems, causing the agent to hang indefinitely waiting for y/n input.

**Use these forms instead:**
```bash
# Force overwrite without prompting
cp -f source dest           # NOT: cp source dest
mv -f source dest           # NOT: mv source dest
rm -f file                  # NOT: rm file

# For recursive operations
rm -rf directory            # NOT: rm -r directory
cp -rf source dest          # NOT: cp -r source dest
```

**Other commands that may prompt:**
- `scp` - use `-o BatchMode=yes` for non-interactive
- `ssh` - use `-o BatchMode=yes` to fail instead of prompting
- `apt-get` - use `-y` flag
- `brew` - use `HOMEBREW_NO_AUTO_UPDATE=1` env var

<!-- BEGIN BEADS INTEGRATION (lightened) -->
## Task Tracking & Session Completion

Follow the tiered process in `docs/process.md`:
- Tier 0: Tactical → good commits + gates are enough.
- Tier 1: Features/evolution → short plans + optional lightweight beads.
- Tier 2: Guiding/architectural/pivots → full spec + plan + research.

**Beads rules (minimalist):**
- Use primarily for Tier 1 and Tier 2.
- Markdown notes and lightweight plans are acceptable for smaller work.
- `bd prime` at session start is recommended.
- `bd remember` for key insights.
- `bd dolt push` is optional.

**Lightened close protocol (mandatory parts):**
1. Run quality gates if code changed.
2. Update tracking (beads for Tier 1/2 or notes).
3. Commit.
4. `git pull --rebase && git push`
5. `git status` must show up to date with origin.
6. Provide handoff context for the next session (updated docs, plans, or beads notes).

**CRITICAL:**
- Work is NOT complete until pushed.
- Never leave meaningful changes stranded locally.
- Prefer the pragmatic tiered model over heavy ceremony.

<!-- END BEADS INTEGRATION (lightened for solo + AI) -->
