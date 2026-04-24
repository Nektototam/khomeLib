# Reader Evolution Backlog

## Зачем этот документ

Зафиксировать execution-oriented backlog для развития reader-а после текущего page-first UX slice. Документ нужен, чтобы не потерять нить refactoring и не смешивать:

- стратегические улучшения reader-а;
- локальные UX-фиксы;
- дорогие архитектурные ставки.

Backlog упорядочен по **ROI**: сначала то, что даёт наибольший product gain относительно effort и минимально рискует сломать уже сильное ядро continuity.

## Приоритетные волны

### Wave 1 — reader maturity must-haves

1. In-book search
2. Reader preferences v1
3. Time left / reading stats

### Wave 2 — research-grade reading

4. Annotations v1
5. Normal mode chrome simplification
6. Reader history / recent positions

### Wave 3 — surface hardening

7. Accessibility hardening
8. Mobile / tablet ergonomics pass
9. Chapter/navigation model 2.0

### Wave 4 — expensive architectural bets

10. Pagination engine refinement

---

## 1. In-book search

### Scope

- search field inside current book;
- match count;
- next/previous match navigation;
- jump to selected match;
- active match highlight;
- session-scoped query persistence.

### MVP boundary

- works in both `text/plain` and `text/html`;
- does not break selection, saved places, or continuity;
- supports jump + highlight + count.

### Risks

- DOM-heavy highlighting on large HTML books;
- mismatch between plain text and rich HTML search semantics;
- possible conflict with current selection popover.

### What to test

- plain-text book search;
- HTML book search;
- next/previous navigation;
- jump to mid/end match;
- clearing search;
- mode switching while search is active.

### Do not do in v1

- regex;
- fuzzy search;
- morphology;
- cross-book search from reader;
- advanced analytics UI.

---

## 2. Reader preferences v1

### Scope

- theme: `light / sepia / dark`;
- font family: `serif / sans`;
- line-height;
- content width;
- shared text-size model for normal + zen;
- persistence of reader prefs.

### MVP boundary

- user can meaningfully change reading comfort in under 15 seconds;
- settings persist between sessions;
- normal and zen stay visually coherent.

### Risks

- preference sprawl / overcomplicated settings UI;
- inconsistent application across modes;
- regressions in current CSS token layer.

### What to test

- save/restore prefs;
- prefs in normal mode;
- prefs in zen mode;
- switching modes without reset;
- contrast/readability of all themes.

### Do not do in v1

- huge settings cockpit;
- custom font uploads;
- OS theme sync if it complicates state model;
- per-book preset system.

---

## 3. Time left / reading stats

### Scope

- estimated time left in current section;
- estimated time left in whole book;
- lightweight reading-speed baseline;
- quiet integration into reader status model.

### MVP boundary

- simple and stable estimate;
- no fake precision;
- remains secondary to reading content.

### Risks

- misleading estimates on short sections;
- noise in status line;
- confusion between section and book estimates.

### What to test

- short chapter;
- long chapter;
- short book;
- long book;
- switching chapter and mode;
- zero/edge reading speed cases.

### Do not do in v1

- gamification;
- dashboards;
- streaks;
- overly sophisticated predictive models.

---

## 4. Annotations v1

### Scope

- formalize `bookmark`, `highlight`, `note`;
- save highlight;
- attach note to highlight;
- annotation list;
- jump from annotation list back to text.

### MVP boundary

- bookmark/highlight/note are distinct user concepts;
- annotations survive reload;
- annotations work in normal and zen mode.

### Risks

- confusion with current `saved places`;
- model creep;
- too much UI too early.

### What to test

- create bookmark;
- create highlight;
- create note;
- list annotations;
- jump to annotation;
- coexistence with saved places.

### Do not do in v1

- color palette;
- export system;
- collaboration;
- social comments;
- annotation tagging.

---

## 5. Normal mode chrome simplification

### Scope

- reduce attentional load in normal mode;
- move secondary utilities into collapsible or drawer-like patterns;
- keep reading context primary.

### MVP boundary

- text and current reading context dominate the screen;
- utility actions remain discoverable but quieter;
- no functional regressions in navigation or saved places.

### Risks

- hiding useful actions too deeply;
- harming research workflow while trying to make UI calmer.

### What to test

- discoverability of TOC;
- discoverability of saved places;
- discoverability of Lyceum actions;
- keyboard navigation of collapsed sections.

### Do not do in v1

- complete layout rewrite;
- highly animated dock system;
- AI-driven adaptive layout.

---

## 6. Reader history / recent positions

### Scope

- last visited positions;
- quick back/return behavior;
- lightweight within-book visit history.

### MVP boundary

- user can return to previous reading points after jumps/search/navigation;
- history does not replace bookmarks or annotations.

### Risks

- history noise;
- overlap with saved places;
- unclear mental model.

### What to test

- jump by chapter;
- jump by search match;
- return to previous point;
- duplicate/history cleanup logic.

### Do not do in v1

- branching navigation tree;
- browser-grade history model;
- cross-device sync.

---

## 7. Accessibility hardening

### Scope

- focus trap / focus restore for zen overlay;
- keyboard-only path;
- landmarks and accessible labels;
- screen-reader semantics;
- reduced motion and contrast validation.

### MVP boundary

- zen open/close is focus-safe;
- major reader controls are understandable without pointer;
- no obvious SR blockers in core flow.

### Risks

- current visual flow may hide semantic issues;
- dialog and focus changes may affect existing UX.

### What to test

- tab/shift+tab order;
- focus restore after zen exit;
- keyboard-only page navigation;
- screen reader labels for regions and controls;
- motion/contrast checks.

### Do not do in v1

- certification-style full WCAG program;
- complex voice features.

---

## 8. Mobile / tablet ergonomics pass

### Scope

- touch target audit;
- safe area handling;
- toolbar density review;
- thumb reach validation;
- portrait/landscape behavior.

### MVP boundary

- reader remains usable and calm on tablet;
- no obvious layout or control-density breakage on narrow screens.

### Risks

- desktop regressions from mobile-driven changes;
- premature over-optimization.

### What to test

- tablet viewport;
- narrow phone-like viewport;
- zen tap zones;
- selection flow on touch;
- toolbar reachability.

### Do not do in v1

- mobile-only reader shell;
- complicated gesture system;
- native-style physics emulation.

---

## 9. Chapter/navigation model 2.0

### Scope

- next/previous chapter actions;
- chapter progress;
- richer TOC hierarchy;
- clearer relation between section and whole-book progression.

### MVP boundary

- chapter progression becomes explicit, not implicit;
- nested structures remain understandable.

### Risks

- too many competing progress metaphors;
- inconsistent source HTML structure.

### What to test

- flat TOC;
- nested TOC;
- malformed or sparse chapter markup;
- mode switching with chapter navigation.

### Do not do in v1

- visual book timeline;
- fully interactive map of the book;
- semantic chapter inference system.

---

## 10. Pagination engine refinement

### Scope

- only if reader becomes strategically central;
- richer page-map model;
- maybe experiments with more physical pagination.

### MVP boundary

- limited, testable, feature-flagged experiment;
- canonical locator remains the source of truth.

### Risks

- high engineering cost;
- continuity regressions;
- still fragile on complex HTML.

### What to test

- plain text;
- rich HTML;
- resize/reflow;
- font changes;
- mode switching;
- restore from persisted locator.

### Do not do in v1

- big-bang rewrite;
- page number as canonical truth;
- expensive architecture work before reader must-haves are closed.

## Recommended execution order

### Sprint-friendly order

1. In-book search
2. Reader preferences v1
3. Time left / reading stats
4. Annotations v1
5. Normal mode chrome simplification

## Strategic note

If priorities compete, prefer:

- **reader-utility-first** over engine-first;
- **continuity-safe improvements** over visually flashy improvements;
- **calm UX** over control density.

The next truly meaningful quality jump will come not from pagination experiments, but from search, preferences, and annotation depth.
