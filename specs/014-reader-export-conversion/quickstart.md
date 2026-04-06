# Quickstart: Reader Export Conversion

## Goal

Проверить, что каталог и backend умеют:

1. продолжать отдавать исходный файл как `original` download;
2. показывать доступные converted export offers для поддерживаемого text-first source;
3. генерировать и переиспользовать cached export artifact;
4. честно сообщать неподдерживаемые export-варианты.

## Preconditions

- текущая ветка: `014-reader-export-conversion`
- локальный стек Aristotle доступен
- `calibre` установлен и команда `ebook-convert` доступна backend/runtime окружению
- в библиотеке есть хотя бы один `fb2`, `epub` или `txt` материал с доступным download path
- если источник archive-backed, backend может материализовать его во временный локальный workspace

## Expected MVP Matrix

На этапе первого implementation slice ожидается минимум такой набор:

- `original` download — для всех уже доступных downloadable sources
- `fb2 -> epub`
- `fb2 -> azw3`
- `txt -> epub`
- `epub -> azw3`

Допускается, что фактический MVP будет уже, если это зафиксировано в tasks/implementation, но `original` download должен оставаться рабочим всегда.

## Manual Smoke Flow

### 1. Open catalog detail

- открыть карточку материала с downloadable source
- перейти к блоку `Файлы и загрузки`
- убедиться, что original download по-прежнему присутствует

### 2. Inspect offers

- открыть chooser / список форматов для основного файла
- убедиться, что для поддерживаемого источника показываются:
  - оригинал;
  - как минимум один converted offer;
  - компактная подпись для Kindle-oriented delivery, если она доступна

### 3. Generate export

- выбрать `EPUB` или `AZW3` offer
- дождаться успешной подготовки артефакта
- скачать файл
- проверить:
  - расширение файла;
  - MIME type / response headers;
  - открываемость на целевом устройстве или в desktop reader

### 4. Repeat download

- повторно выбрать тот же format для того же материала
- убедиться, что пользователь не ждёт полную повторную конвертацию без необходимости
- по логам/API статусу подтвердить reuse готового artifact

### 5. Unsupported path

- открыть материал или target format, для которого matrix не поддерживает export
- убедиться, что UI показывает честный недоступный статус
- original download при этом остаётся рабочим

## Backend Verification Targets

После реализации ожидаются как минимум такие проверки:

- pytest coverage for original file download untouched
- pytest coverage for offer discovery on supported and unsupported formats
- pytest coverage for archive-backed conversion eligibility
- pytest coverage for stale/reuse behavior of generated artifacts

## Frontend Verification Targets

После реализации ожидаются как минимум такие проверки:

- integration coverage for content item detail format chooser
- integration coverage for supported export CTA
- integration coverage for unsupported format messaging
- smoke path confirming original vs converted labels are understandable and compact

## Operational Notes

- Если `ebook-convert` недоступен, UI не должен притворяться, что конвертация возможна.
- Ошибки генерации должны быть различимы от состояния `unsupported`.
- Устаревшие export artifacts должны инвалидироваться по `source_signature`, а не по времени «на глазок».

## Verified Validation Commands

На этом implementation step были успешно прогнаны:

- `backend/.venv/Scripts/python.exe -m pytest tests/test_download_exports_api.py tests/test_content_items_api.py tests/test_opds_api.py -q`
- `Set-Location d:\khomeLib\backend; .\.venv\Scripts\python.exe -m pytest tests/test_download_exports_api.py tests/test_content_items_api.py -q`
- `Set-Location d:\khomeLib\frontend; npm test -- --run tests/integration/content-item-detail.spec.ts`

Рекомендуемый финальный прогон перед merge:

- `Set-Location d:\khomeLib\backend; .\.venv\Scripts\python.exe -m pytest tests`
- `Set-Location d:\khomeLib\frontend; npm test`

Рекомендуемый manual smoke на живом стеке:

1. Убедиться, что `ebook-convert` доступен backend runtime.
2. Открыть карточку книги с `fb2`, `txt` или `epub` source.
3. Проверить chooser в блоке `Файлы и загрузки`.
4. Подготовить `EPUB` или `AZW3`, скачать файл и повторить запрос для cache-hit.
