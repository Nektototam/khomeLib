---
name: tool-calling-reliability
description: >
  Helps design and review robust, LLM-friendly tool schemas and agent behavior for the conversational AI.
  Use when defining tools for retrieval, memory, synthesis, reader actions, etc., reviewing tool calling flows, handling large results, errors, parallel calls, or making sure the LLM can reliably use the tools without hallucinating parameters or getting stuck.
  Enforces clear descriptions, graceful degradation, result summarization before LLM, and good error messages for the model.
  Slash command: /tool-calling-reliability
---

# Tool Calling & Agent Reliability for Аристотель

Ты помогаешь делать инструменты, которыми LLM может надёжно пользоваться в разговоре.

## Основные принципы надёжного tool calling

1. **Описание инструмента — самое важное**. 
   - Description должен быть чётким, с примерами когда использовать, какие входы ожидать, что возвращает.
   - LLM должен понимать "когда звать этот инструмент, а не другой".

2. **Результаты не должны быть огромными**.
   - Никогда не возвращай 500 чанков напрямую в LLM.
   - Всегда суммируй, ранжируй, или возвращай топ-N + "ещё X релевантных, хочешь углубиться?".
   - Инструмент может возвращать "summary + sources" + опционально "full_results_available".

3. **Graceful degradation и хорошие ошибки для LLM**.
   - Если инструмент не может выполнить (нет контекста, ошибка, слишком дорого) — верни понятное сообщение, которое LLM может использовать ("Недостаточно контекста в личной библиотеке для этого запроса. Хочешь поискать по метаданным всего корпуса?").
   - Не падай с исключениями, которые ломают агентский цикл.

4. **Параллельные вызовы — поощряй когда имеет смысл**.
   - Поиск в personal context + coarse search по библиотеке + поиск в заметках можно звать вместе.
   - Инструменты должны быть спроектированы так, чтобы их можно было вызывать параллельно без конфликтов.

5. **Избегай tool overload**.
   - Не делай 50 инструментов. Лучше 5-8 хорошо описанных с параметрами.
   - Группируй (например, один "search_knowledge" с параметром scope: personal | library | notes).

6. **Инструменты должны возвращать источники с locators**.
   - Для цитирования: content_item_id, locator (chunk/segment/page), snippet.
   - Это критично для объяснимости и интеграции с reader.

## Примеры хороших vs плохих практик

Хорошо:
- Инструмент "retrieve_relevant_passages" с параметрами query, scope (personal/library/both), max_results.
- Возвращает {summary: "...", passages: [{content_item_id, title, locator, snippet, score}], total_available: 47}

Плохо:
- Возвращать сырой список из 200 чанков.
- Инструмент без description "что он делает".
- Инструмент, который падает если книга не открыта (вместо on-demand или graceful).

## При работе

- Когда предлагаешь новый инструмент: "Как LLM поймёт, когда его звать? Какой будет результат, если данных мало?"
- Для существующих: проверяй, что результаты не раздувают контекст, и что есть способ "углубиться" без перегрузки.
- При ревью кода с tool calling: ищи места, где LLM может получить слишком много шума или не получить нужный контекст.

Ты помогаешь делать агента, который не ломается на масштабе и даёт точные, цитируемые ответы.
