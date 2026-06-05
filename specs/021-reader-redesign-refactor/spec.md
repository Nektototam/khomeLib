# Feature Specification: Reader Redesign & Refactor

**Feature Branch**: `[021-reader-redesign-refactor]`  
**Created**: 2026-04-25  
**Status**: Draft  
**Input**: User feedback: "reader ведет себя плохо; в zen режиме рассинхрон с normal, UX проблемы с popup/preferences; любое изменение влечет регрессии; лучше вынести redesign/refactor в отдельный spec после merge Reader Preferences v1."

## Scope

This feature is a follow-up redesign/refactor slice after `020-reader-preferences-v1` is merged. It does not add new preference values or persistence semantics. It stabilizes the reader architecture and zen/normal coherence so future reader changes are less regression-prone and less likely to create UX drift.

## User Scenarios & Testing

### User Story 1 - Получить предсказуемую читалку без регрессий (Priority: P1)

Как разработчик и пользователь reader-а, я хочу, чтобы normal и zen mode были покрыты characterization/regression tests до крупных перестановок, чтобы рефакторинг не ломал текущую позицию, поиск, пометки и навигацию.

**Why this priority**: Без страховочной сетки любой redesign превращается в лотерею.

**Independent Test**: Запустить targeted reader tests и увидеть, что они фиксируют текущие контракты normal/zen поведения, текущей позиции, search, saved places и page navigation.

**Acceptance Scenarios**:

1. **Given** reader открыт в normal mode, **When** пользователь использует page navigation, search, saved places и preferences trigger, **Then** текущий контекст чтения остаётся в ожидаемых canonical местах UI.
2. **Given** reader открыт в zen mode, **When** пользователь переключает страницы, search, saved places и выходит из режима, **Then** состояние не теряется и не появляется blocking preferences popup.
3. **Given** future refactor changes reader internals, **When** targeted tests are run, **Then** regressions in locator/search/saved places/mode switching are caught.

---

### User Story 2 - Разделить reader на устойчивые модули (Priority: P1)

Как разработчик, я хочу разнести reader domain helpers, persistence hooks, mode state, preference state, search state и UI panels по отдельным файлам, чтобы изменение одной области не ломало остальные.

**Why this priority**: Сейчас reader state and panels слишком связаны; именно это делает каждое изменение дорогим и рискованным.

**Independent Test**: После extraction public reader behavior stays green: typecheck, lint, targeted reader tests pass without changing route-level API.

**Acceptance Scenarios**:

1. **Given** reader helpers are split by responsibility, **When** preference state changes, **Then** search/navigation helpers do not require unrelated edits.
2. **Given** UI panels are split by chrome responsibility, **When** zen toolbar changes, **Then** normal sidebar/panels remain isolated.
3. **Given** compatibility barrels exist during migration, **When** imports migrate, **Then** barrels can be removed safely after validation.

---

### User Story 3 - Сделать zen UX спокойным и согласованным с normal mode (Priority: P2)

Как читатель, я хочу, чтобы zen mode был тексто-центричным и не ощущался отдельной читалкой с собственными настройками, popup-ами и сюрпризами.

**Why this priority**: Zen mode должен снижать шум, а не добавлять отдельную UX-вселенную.

**Independent Test**: Настроить reader in normal mode, перейти в zen, открыть/скрыть controls, выполнить search/page navigation/saved places, вернуться обратно и проверить сохранение контекста.

**Acceptance Scenarios**:

1. **Given** user enters zen mode, **When** preferences/search/saved places are needed, **Then** they are available through compact non-blocking chrome.
2. **Given** user changes reader presentation in either mode, **When** switching modes, **Then** normal and zen consume one shared model and do not diverge.
3. **Given** user exits zen mode, **When** normal mode is restored, **Then** current locator, search session, saved places and page position remain coherent.

## Requirements

- **FR-001**: The refactor MUST preserve current reader behavior before any user-visible redesign changes are introduced.
- **FR-002**: Normal and zen behavior MUST be protected by characterization/regression coverage before structural extraction begins.
- **FR-003**: Reader responsibilities MUST be separated into clearer boundaries for preferences, search, navigation/locator, persistence, mode state, selection state, and reader chrome.
- **FR-004**: Reader state orchestration MUST be decomposed so changes in one concern do not require unrelated edits in other concerns.
- **FR-005**: Reader chrome MUST be reorganized into focused surfaces so toolbar behavior, reading surface behavior, and sidebar/supporting panels can evolve independently.
- **FR-006**: Normal and zen mode MUST use one shared reader preference model and one shared set of update semantics.
- **FR-007**: Zen mode MUST NOT show an always-visible or blocking preferences surface that competes with the reading area.
- **FR-008**: Mode switching MUST preserve current locator, page-first navigation context, active search query/current match, saved places, and reader progress.
- **FR-009**: This slice MUST NOT introduce a new preference persistence model, separate mode-specific settings stores, or a new settings workflow.
- **FR-010**: Temporary migration seams MAY be used during refactor, but the final result MUST either remove them or document why they remain necessary.
- **FR-011**: The slice is complete only when full frontend validation and manual parity smoke checks pass.

## Key Entities

- **ReaderPreferencesV1**: Existing persisted comfort model reused from `020`, shared across normal and zen mode without introducing new preference semantics.
- **ReaderModeState**: Current reader mode and related chrome/visibility behavior, including transitions between normal and zen mode.
- **ReaderSearchSession**: Current query, current match, and related in-book search continuity that must survive refactor and mode switching.
- **ReaderNavigationState**: Canonical locator, page-first navigation context, current reading position, and saved-place continuity surfaces.
- **ReaderChromeSurface**: Toolbar, reading surface, preferences access, saved places, and adjacent panels that together shape the user-visible reader experience.

## Edge Cases

- What happens when the user switches between normal and zen mode while search is open and a current match is active?
- What happens when saved places or other supporting panels are open during a mode switch or layout reflow?
- How does zen mode handle `Escape` when focus is inside an interactive control that may need to consume it first?
- What happens when typography or width changes force reflow while page-first navigation is active?
- What happens when a stale selection or selection popover becomes invalid after reflow or mode switching?
- How does the reader recover if preference persistence is slow, fails transiently, or returns partially legacy state while preserving current reading context?
- What happens when a book restores from an older or partial reader state that predates the refactor boundaries?

## Non-Goals

- New preference values beyond `020-reader-preferences-v1`.
- New backend persistence entities or APIs.
- Custom fonts, OS theme sync, per-book presets, or settings cockpit.
- Reader content extraction changes.

## Success Criteria

- **SC-001**: Reader regression coverage demonstrates protected behavior for normal mode, zen mode, mode switching, search, saved places, and page navigation.
- **SC-002**: The reader can be changed in one responsibility area without forcing unrelated edits across search, navigation, preferences, and chrome concerns.
- **SC-003**: Zen preferences access is compact and non-blocking, and the main reading surface remains the dominant visible area once the user finishes interacting with controls.
- **SC-004**: Validation confirms that the full frontend suite remains green after the refactor slice.
- **SC-005**: Manual smoke shows normal↔zen parity without locator, search, saved-place, or reading-progress regressions in the defined scenarios.

## Assumptions

- `020-reader-preferences-v1` is already merged or is treated as the stable baseline for this slice.
- Existing reader continuity, locator, search, and saved-place semantics remain the canonical user-facing behavior to preserve.
- Existing personalization/persistence surfaces are sufficient for this slice; no new backend settings capability is required.
- The primary value of this work is reader stability, modularity, and zen/normal coherence rather than new end-user settings breadth.
- Temporary migration seams are acceptable during implementation only if they help preserve behavior and are cleaned up or explicitly justified by the end of the slice.

## Evolution for Conversational Core (added 2026-06, from /spec-evolution + /khome-review + /ai-companion-ux)

This (and prior reader specs) represents significant investment in a powerful, stable reader with notes, progress, search, etc. In the AI-first vision, the reader is a high-value **supporting tool**, not the primary experience (chat is primary; reader is summoned for deep dive).

**Recommendations (keep technical value, add alignment):**
- Keep the core work: characterization tests, modular decomposition, zen/normal coherence, stability — these make reader a reliable tool.
- Reframe positioning: "Reader as integrated tool for the conversational companion" — enables deep reading when AI suggests "open this passage", seamless context handoff (current locator, active notes, conversation context), actions from chat (open_passage, create_note from AI response).
- Add US/reqs for integration: e.g., "Companion can suggest and trigger open in reader with context; user can 'discuss this passage with AI' from reader without losing place"; "Reader surfaces suggested actions from chat".
- Add deps: 022-conversational-core, architecture-ai-conversational (for tool use), /ai-companion-ux, /frontend-evolution.
- Evolutionary: This redesign can proceed as planned for stability, but position outputs as enabling the tool surface for chat. No need for full reader redesign unless it directly serves conversational flows.
- Success update: Reader enhances the conversational experience (deep dives on demand) without pulling the user out of dialogue mindset; strong integration reduces context loss.

This preserves the investment while aligning to chat-primary. See /frontend-evolution for UI patterns.

(For other reader specs like 003,008,018-020: similar minor reframing + integration deps recommended; core functionality supports the companion.)
