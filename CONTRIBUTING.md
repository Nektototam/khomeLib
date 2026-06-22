# Contributing to Аристотель (khomeLib)

Спасибо за интерес к проекту. Мы рады pull request'ам, баг-репортам и улучшениям документации.

## TL;DR

1. Сделайте форк и отдельную ветку.
2. Внесите изменения небольшими логическими шагами.
3. Прогоните quality gates.
4. Откройте Pull Request по шаблону.

## Локальный запуск

Из корня репозитория:

- `task setup`
- `task infra:up`
- `task backend:migrate`
- `task backend:dev`
- `task backend:worker` (опционально)
- `task frontend:dev`

Подробности: `README.md`, `docs/index.md`, `docs/operator/install.md`.

## Требования к изменениям

- Сохраняйте существующие архитектурные контракты и naming conventions.
- Не добавляйте секреты в код, логи, примеры и тестовые фикстуры.
- Для user-visible изменений обновляйте релевантную документацию.
- Для release-sensitive surfaces проверяйте version policy.

## Проверки перед PR

Из корня репозитория:

- `task version:check`
- `task quality`

Если меняется релизная поверхность:

- `task release:check`

## Коммиты и PR

- Пишите понятные commit messages (желательно conventional style).
- Один PR = одна тема.
- В PR указывайте:
  - что изменено;
  - зачем это нужно;
  - как проверяли;
  - есть ли breaking changes.

## Сообщения о багах и feature requests

Используйте templates в GitHub Issues:

- Bug report
- Feature request

## Code of Conduct

Участвуя в проекте, вы соглашаетесь с правилами `CODE_OF_CONDUCT.md`.
