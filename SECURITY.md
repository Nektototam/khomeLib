# Security Policy

## Supported Versions

Мы поддерживаем security fixes для актуальной продуктовой линии.

| Version | Supported |
|---------|-----------|
| 1.4.x | ✅ |
| 1.3.x | ⚠️ best effort |
| 1.2.x | ⚠️ best effort |
| 1.1.x-beta | ⚠️ best effort |
| 1.0.x-beta | ⚠️ best effort |
| < 1.0.0-beta | ⚠️ best effort |

## Reporting a Vulnerability

Пожалуйста, не публикуйте уязвимости в публичных issue.

Для ответственного раскрытия:

1. Отправьте отчёт на `nektototam@gmx.com`.
2. В теме письма укажите: `[khomeLib security] <short title>`.
3. Опишите:
   - шаги воспроизведения;
   - impact/сценарий атаки;
   - затронутые версии/компоненты;
   - возможный mitigation (если есть).

## What to expect

- Первичный ответ: до 72 часов.
- Триаж и подтверждение: обычно до 7 дней.
- Исправление и coordinated disclosure: по согласованному плану с репортёром.

## Scope hints

Особенно важны отчёты по:

- auth/session и access control;
- SSRF/injection/path traversal;
- утечкам секретов/PII;
- небезопасным AI/LLM путям (prompt injection, unsafe tool execution);
- supply chain рискам в зависимостях.
