# Quickstart: Reader Continuity

## Manual smoke flow

1. Запустите backend и frontend локально.
2. Зарегистрируйте нового пользователя или войдите под существующим аккаунтом.
3. Откройте любую `fb2`/`epub`-книгу с разделами через `/items/{id}/read`.
4. Убедитесь, что при самом первом открытии reader не показывает ложный resume banner и не создаёт фиктивный прогресс.
5. Перейдите на другой раздел книги через блок `Разделы` в reader.
6. Обновите страницу reader и проверьте, что:
   - появился блок `Вы остановились здесь`;
   - reader восстанавливает последнее meaningful место;
   - `/me` показывает карточку `Продолжить чтение` с прогрессом, последним местом и временем последнего входа.
7. Для завершённой книги сохраните состояние с `100%`, затем перейдите на новое meaningful место и проверьте, что continuity state корректно перезапускается и книга снова считается активной, а не навсегда завершённой.
8. Откройте ту же книгу под другим пользователем и убедитесь, что continuity state не протекает между аккаунтами.

## Verified validation commands

### Backend

В этой сессии успешно выполнено:

- `Set-Location d:\khomeLib\backend; .\.venv\Scripts\python.exe -m pytest tests/test_personalization_api.py tests/test_reader_api.py -q`
- `Set-Location d:\khomeLib\backend; .\.venv\Scripts\python.exe -m pytest tests`

Результат последнего полного прогона: `131 passed, 1 skipped`.

### Frontend

В этой сессии успешно выполнено:

- `Set-Location d:\khomeLib\frontend; npm test -- --run tests/integration/content-item-reader.spec.ts tests/integration/personalization-flow.spec.ts tests/integration/home-hub.spec.ts tests/unit/personalization-api.spec.ts`
- `Set-Location d:\khomeLib\frontend; npm test`

Результат последнего полного прогона: `23 passed`, `55 passed`.

## Expected UX outcomes

- Reader сначала гидрирует persisted state, а не затирает его cold-start update-ом.
- Слабый default locator с `0%` не ухудшает уже сохранённое meaningful место.
- `/me` и home hub дают явный вход в personal reading loop.
- Reader continuity остаётся строго user-scoped и готова как substrate для follow-up slices вроде zen mode и annotations.
