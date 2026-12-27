# Process for Аристотель (Solo Developer + AI Agent)

**Goal**: Keep the benefits of structure (clear thinking, good handoff to AI, quality, not losing work) while minimizing ceremony and friction that doesn't pay off for a single developer working with an AI coding agent.

This process is intentionally pragmatic. It evolved from heavier SDD + beads usage during the major AI-first pivot (see `khl-vision-pivot-ai-first` and spec 022).

## Core Principles

1. **Thinking before building** — especially for anything that affects architecture, user experience, scale, or long-term direction.
2. **Persistent context for the AI** — the agent has limited memory across sessions. Good written artifacts are the best way to keep alignment.
3. **Git discipline** — work is not done until it is committed and pushed. Never leave meaningful changes stranded locally.
4. **Strong quality gates** — lint, typecheck, version surfaces, tests (where applicable) remain non-negotiable.
5. **Pragmatism over purity** — different levels of formality for different sizes of work. Full ritual for everything creates more overhead than value.
6. **.grok/skills/ are first-class** — project-specific skills (especially `/aristotle`, `/khome-review`, `/spec-evolution`, `/retrieval-design`, etc.) are one of the highest-ROI parts of the current setup. Use them heavily.

## When to Use Which Tier (Decision Guide)

Use this quick checklist at the start of any non-trivial piece of work:

| Вопрос                                      | Если "да" → Tier | Типичные примеры |
|---------------------------------------------|------------------|------------------|
| Это мелкий багфикс / рефакторинг / правка? | **Tier 0**      | Исправление бага в reader, мелкий рефакторинг сервиса, обновление версии в одном месте |
| Работа затрагивает одну-две области и не меняет архитектуру / видение? | **Tier 1** | Новая фича в retrieval, эволюция reader после 021, улучшение chunking |
| Это пивот, новая крупная подсистема, или сильно влияет на масштаб/стоимость/пользовательский опыт в целом? | **Tier 2** | Conversational Core (022), новая стратегия retrieval + on-demand, смена приоритетов видения |
| Работа растёт и всплывают архитектурные вопросы? | Эскалируй выше | Tier 0 → 1 или Tier 1 → 2 |

**Правило эскалации**: Если во время работы понимаешь, что это больше, чем ты думал — остановись и повысь tier (создай plan / spec). Лучше переоценить, чем недодокументировать важное.

## Work Tiers

Use the right level of process for the size and impact of the change.

### Tier 0 — Tactical changes
**Examples**: Bug fixes, small refactors, minor UI tweaks, one-off improvements, configuration changes, small test additions.

**Required artifacts**:
- Clear commit message explaining *why* (not just what).
- Run relevant quality gates before pushing (at minimum the fast ones: `version:check`, lints).

**Tracking**:
- Commit message + optional 3-8 line note at the end of the session is enough.
- No beads required.
- No spec/plan required.

**Session overhead**: Minimal.

### Tier 1 — Features and evolutionary work
**Examples**: New meaningful feature, significant evolution of an existing component, non-trivial integration, meaningful improvements to retrieval / reader / ingestion, etc.

**Recommended artifacts**:
- Short design note or `plan.md` (can be lightweight — 1-2 pages is often enough).
- Update existing specs with an "Evolution for ..." section when relevant (highly recommended pattern).
- Break work into a few clear steps (can be in the plan, in commit messages, or lightly in beads).

**Tracking**:
- Beads is *recommended* but not mandatory. Use it for visibility and handoff when the work spans multiple sessions.
- Markdown notes, a short `plan.md`, or dated entries are acceptable alternatives.
- `bd remember` is encouraged for key decisions or insights.

**Session overhead**: Moderate. Focus on clarity, not ceremony.

### Tier 2 — Guiding, architectural, or directional changes
**Examples**: Major vision pivots, new large subsystems (e.g. conversational core), significant architecture shifts, changes that affect many existing specs and components, new cost/scale/performance strategies.

**Required artifacts**:
- Guiding `spec.md` (following the spirit of previous Spec Kit work).
- Supporting `plan.md` (implementation approach).
- `research/` or dedicated research documents when the topic is complex (cost, retrieval strategy, synthesis, etc.).
- Updates to vision.md, architecture docs, and relevant skills.
- Evolution sections in affected older specs.

**Tracking**:
- Beads is useful here for breaking the work into trackable pieces and for long-term visibility.
- Full use of `bd create / update --claim / close` + notes is appropriate.

**Session overhead**: Highest — this is where the investment in thinking pays off the most.

## Task Tracking with Beads (Minimalist Approach)

We keep beads, but in a deliberately lightweight form suited to solo + AI work.

- **Primary mode**: `no-db: true` (jsonl is the source of truth). This is intentional.
- Use beads mainly for **Tier 1 and Tier 2** work.
- For Tier 0 and small items, ordinary commit messages, short notes, or a `worklog/` file are perfectly fine.
- Commands to use regularly:
  - `bd prime` (to refresh context at the start of a session)
  - `bd create`, `bd update --claim`, `bd close`, `bd show`
  - `bd remember` for persistent insights that should survive context loss
- **bd dolt push** is **optional**. Do it when it works cleanly. Do **not** let Dolt problems block real work. The jsonl + git is the reliable layer.
- The old strict rule "use bd for *ALL* task tracking, no markdown TODOs ever" is relaxed. Markdown notes and lightweight plans are acceptable for smaller work.

Beads here is a *tool for visibility and handoff*, not a source of process religion.

### Рекомендуемый лёгкий трекинг через worklog/

Для большинства сессий (особенно Tier 0 и Tier 1) удобнее всего вести хронологию в `worklog/YYYY-MM.md`.

См. пример и шаблон в [worklog/2025-06.md](../worklog/2025-06.md).

Это заменяет тяжёлые beads-записи для мелкой и средней работы и отлично работает вместе с AI (легко читать в следующем сеансе).

## Session Workflow (Lightened Close Protocol)

At the end of a meaningful work session, do the following:

1. **Quality gates** (if code changed):
   - `task version:check`
   - Relevant lints (`backend:lint`, `frontend:lint`)
   - `task release:check` or targeted tests when appropriate

2. **Update tracking & handoff**:
   - Tier 0: достаточно хорошего коммита.
   - Tier 1/2: обнови beads (опционально) или/и добавь запись в `worklog/YYYY-MM.md`.
   - Запиши ключевые решения и что осталось.

3. **Commit** with a clear message that explains the change and its motivation.

4. **Push**:
   ```bash
   git pull --rebase
   git push
   git status   # Must show "up to date with origin" (or equivalent)
   ```

5. **Optional**:
   - `bd dolt push` (only if you're actively using beads for this piece of work and it succeeds without drama).
   - Update high-level docs (`roadmap.md`, `vision.md` и т.д.) если было изменение направления.

**Non-negotiable**: Meaningful work must be committed and pushed before the session is considered complete. This protects against context loss and machine changes.

### Рекомендуемый шаблон handoff (в worklog или в конце заметки)

```markdown
## YYYY-MM-DD — [Краткое название]

**Tier**: 0 / 1 / 2
**Что сделано**:
- 
**Ключевые решения**:
- 
**Осталось / что делать в следующую сессию**:
- 
**Артефакты**: коммиты, файлы specs/, beads id (если есть)
**Гейты**: version:check + lint — OK
**Навыки, которые стоит загрузить в следующий раз**: /aristotle, /khome-review, ...
```

Это сильно помогает AI быстро войти в контекст после компакшена или перерыва.

## Specification-Driven Development (SDD)

- Full SDD (detailed `spec.md` + `plan.md` + supporting artifacts) is reserved primarily for **Tier 2** work.
- For Tier 1, a focused plan or design note inside the feature area is usually sufficient.
- The pattern of adding "Evolution for Conversational Core (spec 022)" sections to older specs when reframing them is excellent — keep using it.
- Existing specs in `specs/` remain valuable as historical context and as targets for evolutionary updates. They are not sacred.

The `specs/` directory is for **execution-grade thinking on significant slices**, not for every small change.

## Role of Project Skills (`.grok/skills/`)

These are one of the most effective parts of the current setup — часто дают больше пользы, чем тяжёлый beads-трекинг.

**Когда загружать**:
- В начале почти любой сессии (минимум `/aristotle` + `/khome-review`).
- Tier 1–2: обязательно загружай специализированные (`/retrieval-design`, `/synthesis-strategy`, `/on-demand-materialization`, `/spec-evolution` и т.д.).
- При любом ревью или планировании — используй `/khome-review`.

- Load relevant skills early (`/aristotle`, `/khome-review`, `/retrieval-design`, `/synthesis-strategy`, `/spec-evolution`, etc.).
- They encode hard-won constraints (600k+ scale, personal context priority, deep text access even for unread books, cost awareness, evolutionary UI, etc.).
- Treat skill maintenance as first-class work when the vision or architecture shifts.

## Quality and Safety

- Quality gates (version surfaces, linters, type checking, release:check, relevant tests) stay strict.
- Characterization / regression tests are especially valuable for reader, retrieval, and ingestion flows.
- When doing evolutionary work on old components, prefer behavior-preserving changes + tests.

## When to Escalate

- If a Tier 0 or Tier 1 item keeps growing or reveals deeper architectural questions → promote it to the next tier and create proper artifacts.
- Major vision or priority shifts should always trigger at least a Tier 2 guiding spec or a substantial update to `docs/vision.md` + architecture docs.

## Работа с legacy beads-записями

Старые `khl-*` issue (особенно из периода тяжёлого beads) можно:
- Оставить как исторический лог.
- Добавлять заметки вида "Historical — see docs/process.md for current lightweight approach".
- Не тратить время на принудительный перевод всего в новый формат. Новые задачи заводим по облегчённым правилам.

## Summary

- **Tier 0**: Commit + gates. Light.
- **Tier 1**: Short plan + optional light beads. Clear.
- **Tier 2**: Full spec + plan + research. Heavy thinking, high value.
- Beads: Useful tool, used minimally and pragmatically. jsonl is truth. Dolt is secondary.
- Git push discipline: Non-negotiable.
- Specs and skills: Invest where they reduce future confusion for you and the AI.

This process is meant to be adjusted as the project and your working style evolve. The goal is sustainable progress with an AI collaborator, not perfect adherence to any methodology.

---

**Related files**:
- `CLAUDE.md` and `AGENTS.md` (agent instructions — should reflect this lighter model)
- `specs/README.md`
- `docs/roadmap.md`
- `.beads/config.yaml` (no-db: true is the current operating mode)