# Frontend

В этой директории расположен user-facing web UI для `Аристотеля`.

## Что сейчас реализуется

- анонимный и authenticated каталог книг и документов;
- metadata-only поиск по общему каталогу;
- отдельный маршрут `/me/search` для личного полнотекстового поиска;
- маршрут `/me` с personal reading context и resume CTA для активных книг;
- обычная пагинация списка;
- detail page карточки книги или документа;
- download-ссылки на связанные файлы и compact chooser совместимых export-форматов;
- индикатор text readiness и личной доступности для reader / AI.
- continuity-friendly reader: persisted resume без cold-start reset и компактный current-context блок прямо на reader surface.

Ключевая UX-граница текущего frontend slice:

- `/catalog` ищет только по metadata и не делает скрытый semantic/full-text fallback;
- results workspace каталога открывается только после выбора автора; без `author` список не рендерится и не запрашивается;
- compact и detailed режимы каталога всегда группируют выдачу по языкам и сериям и не используют отдельную preview-колонку;
- название карточки в каталоге ведёт в detail page, а рядом с каждой книгой есть checkbox для будущих групповых операций;
- `/me/search` ищет только внутри личных копий текущего пользователя;
- catalog list и detail pages явно подсказывают handoff из общего каталога в личную библиотеку.

## Запуск локально

1. Убедитесь, что backend работает на `http://127.0.0.1:8000/api/v1`
2. При необходимости скопируйте `.env.example` в `.env.local`
3. Установите зависимости в `frontend/`
4. Запустите dev-сервер фронтенда

Ожидаемая переменная окружения:

- `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1`

Если переменная не задана, используется этот же localhost URL по умолчанию.

## Качество кода

Во frontend теперь зафиксирована единая policy для линтинга и форматирования.

Основные команды:

- `npm run lint` — проверка `ESLint` для `Next.js` + `TypeScript` policy;
- `npm run lint:fix` — автоматическое исправление безопасных lint-нарушений;
- `npm run format:check` — проверка форматирования через `Prettier`;
- `npm run format` — применение `Prettier` ко всему frontend-дереву;
- `npm run typecheck` — строгая проверка TypeScript;
- `npm run test` — прогон Vitest-набора.

Практика использования:

- перед коммитом запускать как минимум `npm run lint`, `npm run typecheck` и `npm run test`;
- при массовых stylistic-изменениях сначала запускать `npm run format`, затем `npm run lint`;
- новые файлы и правки должны следовать `.editorconfig`, `eslint.config.mjs` и `.prettierrc.json`.

### Download/export UX

Карточка книги или документа теперь сначала сохраняет original download как мгновенный fallback, а затем поверх него подгружает compact format chooser для поддерживаемых converted offers.

Текущий MVP-поток:

- оригинал всегда остаётся canonical CTA;
- `EPUB` показывается как universal export для text-first источников;
- `AZW3` показывается как Kindle-oriented sideload option там, где он реально поддерживается;
- если `ebook-convert` недоступен, UI честно показывает недоступность и не обещает несуществующий экспорт.

## Аутентификация и персонализация

Frontend-поток логина, регистрации и personal/admin access теперь рассчитан на same-origin
session cookie. В обычной локальной разработке браузер работает через internal proxy routes,
а server components / server actions проксируют текущую session cookie в backend.

Reader continuity тоже завязана на этот же session-backed поток: reader сначала читает
`GET /me/content-items/{id}/reader-state`, восстанавливает сохранённое meaningful место,
и только после реального movement/context change синхронизирует обновлённый state обратно в backend.

Это означает, что для типового dev-сценария больше не требуется отдельный frontend-side bridge
для backend admin HTTP Basic Auth.

## Логи и ротация

Frontend runtime теперь запускается через тонкий wrapper, который пишет stdout/stderr Next.js в rotating log-файлы:

- `frontend/logs/frontend-dev.log`
- `frontend/logs/frontend-build.log`
- `frontend/logs/frontend-start.log`

Настройка выполняется переменными окружения:

- `KHOMELIB_FRONTEND_LOG_DIR` — каталог логов (по умолчанию `frontend/logs`)
- `KHOMELIB_FRONTEND_LOG_MAX_BYTES` — размер файла до ротации
- `KHOMELIB_FRONTEND_LOG_BACKUP_COUNT` — число backup-файлов

Server-side admin actions и internal proxy также пишут structured JSON logs в stdout/stderr, поэтому они автоматически попадают в эти файлы.

## Frontend baseline для следующей итерации UI/UX

Для следующего этапа редизайна проект зафиксировал и уже начал внедрять UI baseline:

- `Tailwind CSS`;
- `Radix UI`;
- `shadcn/ui`;
- `react-hook-form` + `Zod`;
- `TanStack Table` для operator-facing таблиц;
- `Lucide` для иконографии.

Сейчас в проекте уже подключены:

- `Next.js 16` + `React 19`;
- `Tailwind CSS v4` foundation через `app/globals.css` и `postcss.config.mjs`;
- `components.json` для `shadcn/ui`;
- Radix-based shared primitives для `dialog`, `sheet`, `tabs`, `popover`, `tooltip` и `dropdown-menu` в `components/ui/`;
- канонический `Form` (`FormField` / `FormLabel` / `FormControl` / `FormMessage`) и layout-only `Field` для native GET-фильтров;
- shared `DataTable` на `TanStack Table` для operator-facing таблиц;
- shared page-shell primitives для hero/section/entry surfaces в `components/ui/page-shell.tsx`;
- базовые shared utilities и primitives в `lib/utils.ts` и `components/ui/`.

Это не означает мгновенную big-bang миграцию. Текущий custom CSS/UI слой поддерживается как переходный, но новые сложные primitives, form/table infrastructure и accessibility-heavy widgets не должны разрабатываться с нуля без отдельного архитектурного решения.

Подробный план миграции и правила использования baseline описаны в `docs/frontend-ui-baseline.md`.
