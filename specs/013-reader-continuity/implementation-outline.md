# Reader Continuity — Implementation Outline

## Product target

Сделать `reader continuity` первым execution-grade slice внутри reader workspace: пользователь должен надёжно возвращаться к книге, видеть текущий контекст чтения и продолжать чтение одним очевидным действием.

## Existing substrate

### Backend

- `backend/app/api/routes/me.py`
  - `GET /api/v1/me/context`
  - `GET /api/v1/me/content-items/{id}/reader-state`
  - `PUT /api/v1/me/content-items/{id}/reader-state`
- `backend/app/services/personalization.py`
  - `get_personal_context(...)`
  - `get_reader_state(...)`
  - `save_reader_state(...)`

### Frontend

- `frontend/components/reader/reader-view.tsx`
  - already persists reader state on mount
- `frontend/components/app/personal-context.tsx`
  - already renders `continue_reading` and `recently_opened`
- `frontend/lib/api/personalization.ts`
- `frontend/lib/server/personalization.ts`
- `frontend/lib/types/personalization.ts`

## Core implementation decision

Не строить новую persistence-модель. Вместо этого:

1. ужесточить semantics сохранения reader state;
2. гидрировать reader из уже сохранённого state;
3. сделать continuity видимым через resume CTA и current-context UI.

## Proposed execution slices inside the feature

### 1. Backend semantics hardening

#### Backend goals

- Зафиксировать, что считается meaningful reader state.
- Исключить ситуации, когда слабый default-state перетирает более ценный saved state.
- Подготовить backend DTO/use-cases для компактного current-context summary.

#### Backend changes

- Уточнить semantics `save_reader_state(...)`:
  - не ухудшать уже сохранённый locator слабым дефолтом без реального прогресса;
  - не превращать каждое открытие страницы в ложный signal активности;
  - различать first open, true resume и meaningful progress update.
- При необходимости расширить `ReaderStateDto` или `PersonalContextResponse` дополнительными continuity-friendly полями без breaking change.
- Нормализовать locator shape для разных режимов чтения:
  - chapter/html anchor;
  - plain-text paragraph anchor;
  - chunked offset/page anchor.

#### Backend candidate files

- `backend/app/services/personalization.py`
- `backend/app/schemas/personalization.py`
- `backend/app/api/routes/me.py`
- backend tests around personalization and reader state

### 2. Reader hydration and resume flow

#### Hydration goals

- При открытии reader сначала восстанавливать уже существующий meaningful state.
- Делать resume deterministically и без лишних reset-эффектов.

#### Hydration changes

- В `reader-view` сначала попытаться получить persisted reader state.
- Разделить:
  - hydration of saved state;
  - initial default state only when no saved state exists;
  - subsequent save operations triggered by actual user movement/progress.
- Добавить функцию разрешения effective reading position:
  - remote state first;
  - local fallback only where it действительно полезен;
  - default locator only as last resort.
- Для html/plain/chunked reader определить единый internal notion of current place.

#### Hydration candidate files

- `frontend/components/reader/reader-view.tsx`
- `frontend/lib/api/personalization.ts`
- `frontend/lib/server/personalization.ts`
- `frontend/lib/types/personalization.ts`

### 3. Continuity UX on personal surfaces

#### Goals

- Сделать continuity видимым, а не просто существующим в API.
- Превратить `continue_reading` из списка истории в активный workspace signal.

#### Proposed changes

- На `/me` усилить карточки `continue_reading`:
  - явный CTA `Продолжить чтение`;
  - last opened;
  - progress;
  - краткий current-context hint when available.
- В reader surface добавить compact current reading context block:
  - where you are;
  - last opened;
  - progress;
  - resume semantics explanation in compact wording.
- Сохранить UI компактным: без длинных служебных текстов, с упором на quick-scan context.

#### Candidate files

- `frontend/components/app/personal-context.tsx`
- `frontend/components/reader/reader-view.tsx`
- optionally related app routes if data fetching needs adjustment

### 4. Test coverage

#### Backend test coverage

- Add/extend tests in:
  - `backend/tests/test_personalization_api.py`
- Cover:
  - state survives reopen;
  - weak default state does not clobber meaningful saved state;
  - personal context ordering and continue-reading entries remain correct;
  - locator normalization / unsupported locator fallback.

#### Frontend test coverage

- Extend:
  - `frontend/tests/integration/content-item-reader.spec.ts`
  - related personalization or `/me` integration tests
- Cover:
  - reader hydrates from saved state;
  - resume CTA is visible on chosen surface;
  - opening reader with no prior state produces correct first-open UX;
  - current-context block renders expected data.

## MVP acceptance target

Фича считается готовой, когда:

1. reader reliably restores the last meaningful place;
2. opening a book no longer blindly resets continuity to zero/default;
3. `/me` and/or reader surface expose one obvious resume action;
4. user can understand active reading context without digging through generic history;
5. backend and frontend automated tests cover both first-open and resume paths.

## Deliberate non-goals

- annotations / highlights / bookmarks;
- broad reading analytics;
- zen mode implementation itself;
- Lyceum / AI behavior;
- full multi-device sync conflict resolution.

## Recommended next Spec Kit steps

1. Treat `spec.md` in this folder as canonical draft.
2. Generate `plan.md` for this slice.
3. Generate `tasks.md` after plan/data-model/contracts are clarified.
