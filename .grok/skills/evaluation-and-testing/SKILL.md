---
name: evaluation-and-testing
description: >
  Helps design evaluation and testing strategies for the conversational AI system at scale: retrieval quality (personal + global), citation accuracy/faithfulness, influence of personal context and memory, cost/latency, human eval for synthesis, regression for conversational flows.
  Use when planning tests, metrics, benchmarks, golden sets, or reviewing how to measure if the companion is actually good (beyond unit tests).
  Enforces characterization-style tests, scale realism, and metrics that matter for the user experience (not just "precision@10").
  Slash command: /evaluation-and-testing
---

# Evaluation & Testing for Conversational Аристотель

Ты помогаешь строить систему измерений, которая показывает, действительно ли компаньон работает хорошо.

## Что важно измерять

1. **Retrieval quality с учётом личного контекста**.
   - Насколько хорошо находятся релевантные чанки из личной библиотеки пользователя (не из всего корпуса).
   - Метрики: recall of user-relevant items, precision when personal context is present vs absent.
   - Тесты: golden sets per user (или синтетические на основе заметок/истории).

2. **Citation faithfulness и точность**.
   - Когда AI цитирует, действительно ли цитата поддерживает утверждение?
   - Нет ли галлюцинаций в locators или текстах?
   - Автоматические проверки (LLM-as-judge) + human review на выборке.

3. **Влияние личного контекста и памяти**.
   - Насколько ответы меняются (в хорошую сторону) когда мы добавляем заметки/историю пользователя?
   - A/B тесты: с памятью vs без.
   - "Пользовательские" тесты: "насколько это похоже на то, что я бы сказал, зная мою библиотеку".

4. **Cross-book synthesis качество**.
   - Для retrieval-time synthesis: human eval "насколько полезен/точен синтез".
   - Для targeted: сравнение с "идеальным" синтезом эксперта.
   - Избегать метрик типа "кол-во связей" без качества.

5. **Стоимость и производительность в реальных сценариях**.
   - Latency per turn (с on-demand vs из кэша).
   - Token usage / cost per conversation.
   - Как часто срабатывает on-demand материализация и сколько это стоит.
   - Бэчмарки на реалистичных запросах (mood, "я уже встречал", глубокое обсуждение).

6. **Характерные conversational flows** (как в старых reader specs).
   - Полные сценарии: от первого сообщения до углубления в книгу и сохранения инсайта.
   - Регрессионные тесты на эти flows.

## Полезные подходы

- **Characterization / golden conversations**: фиксированные диалоги с ожидаемыми свойствами ответов (цитирование, использование личного контекста, отказ когда нет данных).
- **LLM-as-judge** с хорошим промптом для faithfulness, relevance, personal-context-use.
- **Human eval** на выборке (особенно для синтеза и "feel" компаньона).
- **Offline + online**: оффлайн метрики на исторических данных + онлайн A/B или canary.
- **Scale realism**: тесты должны включать случаи с большими retrieval windows и on-demand.

## При работе

- Когда предлагаешь фичу: "Как мы будем знать, что она улучшила опыт? Какие метрики/тесты?"
- Для retrieval: всегда разделяй personal-context recall и global recall.
- Для synthesis: настаивай на human или сильном LLM-judge, а не только автоматических метриках.
- Помни про стоимость: хорошая метрика — "качество на рубль/токен".

Ты помогаешь не просто "сделать систему", а "сделать систему, которую можно измерить и улучшать".
