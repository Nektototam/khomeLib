---
name: khomelib-frontend-ui
description: >-
  Guidelines for building, redesigning, and polishing frontend pages and UI
  components in Аристотель (khomeLib). Use whenever creating or modifying views,
  layouts, styling, or interactions under `frontend/app/` or
  `frontend/components/`.
---

# khomeLib Frontend UI Guidelines

Аристотель (`khomeLib`) is a workspace-first web application (conversational AI
chat, library catalog, e-book reader, Lyceum workspace, and operator/admin
console) built on Next.js 16, React 19, Tailwind CSS v4, Radix UI, and
shadcn/ui. Prioritize clarity, calm reading ergonomics, and consistency with the
existing design system over decorative marketing patterns.

## 1. Design System & Styling Discipline

- **Reuse existing UI primitives first**: Check `frontend/components/ui/`
  (`button`, `card`, `data-table`, `dialog`, `dropdown-menu`, `empty-state`,
  `error-state`, `form`, `form-layout`, `loading-state`, `page-shell`,
  `popover`, `select`, `sheet`, `status-card`, `table`, `tabs`, `tooltip`) and
  `lucide-react` icons before creating new primitives.
- **Preserve the warm paper/library tokens**: Keep the established palette and
  tokens in `frontend/app/globals.css` (`--background: #f7f3ee`,
  `--foreground: #231f20`, `--muted: #655d5a`, `--accent: #2f6f5e`,
  `--danger: #a03d3d`, `--ui-*` variables, `.app-shell-library` `1180px`,
  `.app-shell-operator` `1440px`). Do not introduce competing color schemes.
- **Do not bloat `globals.css`**: Prefer Tailwind v4 utilities mapped to the
  existing `@theme inline` tokens over adding new custom CSS classes to
  `frontend/app/globals.css` unless a pattern is truly shared across multiple
  surfaces.

## 2. Workspace-First Layout & Visual Restraint

- **Open directly into live content**: Chat, catalog, reader, Lyceum, personal
  library, and admin pages must lead immediately with the workspace, controls,
  or data — never push primary tools below a `100vh` marketing hero banner or
  decorative stat strip.
- **Avoid nested `card-in-card` cages**: Group subsections inside a panel using
  whitespace, `1px` dividers (`border-border`), or subtle surface tint
  (`--surface-soft` / `--ui-muted`) instead of wrapping bordered cards inside
  other bordered cards.
- **Use proper selection controls**: For filters, view modes, grouping, and
  reader/catalog settings, use connected segmented controls, `Tabs`, `Select`,
  radios, or switches rather than clusters of separate bordered buttons.
- **Keep badges and actions purposeful**:
  - Reserve badges/chips for genuine semantic metadata (scan job status, media
    format, metadata quality, language, roles). Do not add decorative
    non-interactive pills, `01`/`02` heading prefixes, or fake `LIVE`/`SCROLL`
    cues.
  - Keep one clear primary action per panel or section; use secondary/ghost
    variants for supporting actions so action bars do not turn into button
    walls.

## 3. Typography & Russian UI Copy

- **Tight typographic scale**: Use at most `3` distinct body font sizes per view
  (`4` in dense admin/catalog tables). Differentiate subheadings, metadata, and
  labels via font weight and `--muted` color rather than inventing intermediate
  sizes. Avoid `< 13px` (`0.8125rem`) for primary readable UI text.
- **Tabular figures for data**: Apply `tabular-nums` (`font-variant-numeric:
  tabular-nums`) to all counts, reading progress percentages, timestamps,
  pagination indices, and numeric table columns.
- **Comfortable reading measure**: Keep long-form prose (reader, Lyceum
  explanations, empty/help descriptions) constrained to `<= 65ch` where it does
  not conflict with user-selected reader preferences in `components/reader/`.
- **Clean Russian UI copy**: Use sentence case for UI labels, buttons, and table
  headers (avoid tracked-out `ALL CAPS` micro-labels). Write direct, functional
  Russian copy without filler slogans or `<br><em>` headline splits.

## 4. Motion, Contrast & Accessibility

- **Contrast & focus**: Ensure all text and muted labels meet WCAG AA (`4.5:1`)
  against their actual surface (`--background`, `--surface`, `--ui-card`), and
  preserve clear `:focus-visible` outlines on interactive elements.
- **Calibrated transitions**: Keep interactive transitions brisk
  (`140ms–240ms`, ease-out) and animate explicit properties (`opacity`,
  `transform`, `color`, `background-color`, `border-color`) — never use
  `transition: all` or `transition-all`.
- **Reduced motion & states**: Honor `@media (prefers-reduced-motion: reduce)`
  and always handle loading (`LoadingState`), empty (`EmptyState`), and error
  (`ErrorState`) states cleanly.

## 5. Pre-Delivery Verification

1. **Static & unit checks** (from `frontend/`):
   - `npm run typecheck`
   - `npm run lint`
   - `npm run test`
2. **Visual inspection** (when browser/screenshot tools are available and the
   change affects visible UI):
   - Inspect both **desktop** (above the fold + scrolled sections) and **mobile
     (`390x844`)** viewports.
   - Verify no horizontal overflow, no clipped labels or nav collisions, clean
     hierarchy without `card-in-card` clutter, and proper contrast across all
     modified states.
