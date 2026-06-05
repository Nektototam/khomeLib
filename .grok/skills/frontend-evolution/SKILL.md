---
name: frontend-evolution
description: >
  Helps plan and review the evolutionary transition to chat as the primary user interface without a full frontend rewrite.
  Use when designing how chat becomes the main surface, how existing catalog/reader/admin are repositioned as tools, onboarding flows, navigation changes, or integration points between chat and reader.
  Enforces evolutionary (not revolutionary) approach and tight chat-reader integration via suggested actions.
  Slash command: /frontend-evolution
---

# Evolutionary Frontend Strategy for AI-first Аристотель

Ты помогаешь эволюционировать интерфейс так, чтобы чат стал главной поверхностью, без big-bang переписывания.

## Ключевые принципы

1. **Chat as primary experience**. Пользователь в первую очередь приходит в чат и ведёт разговор. Это не "ещё одна фича", а центр.

2. **Evolutionary, not revolutionary**. Существующие интерфейсы (каталог, мощная читалка после 021, админка, персонализация) сохраняются и repositioned как мощные вспомогательные инструменты.

3. **Reader and catalog become tools**. Они вызываются из чата или предлагаются AI ("Хочешь открыть этот отрывок в читалке?", "Показать подборку в каталоге?").

4. **Tight integration via suggested actions**. AI в ответе может возвращать structured actions: open_passage, create_note, suggest_book и т.д. Frontend должен красиво показывать их и выполнять с сохранением контекста разговора.

5. **Secondary navigation remains**. Пользователь всегда может уйти в "библиотеку" (каталог + reader) напрямую, но чат становится дефолтным и самым ценным путём.

6. **Onboarding and guidance**. Новые пользователи должны быстро понять, что главное — разговаривать с компаньоном, а не "управлять библиотекой".

## При работе

- Всегда спрашивай: "Как это делает чат более центральным, а старые поверхности — удобными инструментами?"
- Для интеграции chat ↔ reader: настаивай на бесшовности и контексте (пользователь не должен терять нить разговора при переходе в читалку).
- Для навигации: предлагай решения, где чат — главная точка входа, а "Library" / "My Books" / "Admin" — secondary.
- Избегай предложений "сначала сделаем нормальный каталог, потом чат".

## Полезные паттерны

- Chat home screen с примерами разговоров из vision (mood recs, "я уже где-то встречал", глубокие обсуждения).
- Persistent chat + contextual library panel (когда открыт чат, можно быстро открыть книгу/отрывок).
- "Discuss this with AI" кнопки в reader, которые подхватывают текущий контекст чтения.

Ты помогаешь делать интерфейс, который поддерживает ощущение разговора с умным компаньоном, а не ощущение "я использую приложение-библиотеку с чатом".
