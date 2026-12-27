# Scripts

Служебные скрипты для версионирования, подготовки деплоя, диагностики и экспериментов с LLM.

## Versioning & Deploy

- `versioning/manage_version.py` — проверка и обновление канонической версии (`version.json`) и всех поверхностей проекта (`task version:show|check|bump`).
- `deploy/prepare_deploy.py` — подготовка артефактов/конфигурации к деплою.

## Diagnostics & Experiments

- `experiment_native_ollama.py`, `experiment_openrouter.py` — исследовательские скрипты сравнения провайдеров.
- `test_gemma4_conversational.py`, `test_gemma4_diagnostic.py`, `test_gemma4_minimal.py`, `test_gemma4_ollama.py`, `test_gemma4_raw.py`, `test_gemma_wsl.py` — диагностические пробы моделей Gemma (локально / WSL).
