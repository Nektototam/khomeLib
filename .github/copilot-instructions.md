# Project instructions status

- [x] Verify that the `copilot-instructions.md` file in the `.github` directory is created.
- [x] Clarify Project Requirements — зафиксирован documentation-first мета-проект для локального AI-книжного сервера поверх NAS-библиотеки.
- [x] Scaffold the Project — созданы базовые каталоги и стартовые файлы проекта.
- [x] Customize the Project — добавлены `README.md`, vision, MVP, architecture, roadmap, ADR-документы и backend skeleton на FastAPI.
- [x] Install Required Extensions — не требуется на текущем documentation-first этапе.
- [x] Compile the Project — backend skeleton успешно синхронизирован через `uv sync --dev`, smoke-тесты и `ruff check` проходят.
- [x] Create and Run Task — не применимо: отдельная `tasks.json` пока не добавлялась, команды запуска зафиксированы в `backend/README.md`.
- [x] Launch the Project — backend skeleton готов к локальному запуску через `uv run uvicorn app.main:app --reload`.
- [x] Ensure Documentation is Complete — базовая документация создана и служебные HTML-комментарии удалены.

- Keep communication concise and focused.
- Follow development best practices.

## graphify

Before answering architecture or codebase questions, read `graphify-out/GRAPH_REPORT.md` if it exists.
If `graphify-out/wiki/index.md` exists, navigate it for deep questions.
Type `/graphify` in Copilot Chat to build or update the knowledge graph.
