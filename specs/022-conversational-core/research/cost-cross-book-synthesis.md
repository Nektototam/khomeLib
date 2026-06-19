# Cost-aware cross-book synthesis strategy

> Research note for spec 022 (E.2 / Phase 3).
> Author: AI agent, 2026-06.

## Problem

Cross-book synthesis — сравнение позиций нескольких авторов по одному вопросу —
самая дорогая операция в conversational core:

- нужно достать чанки из ≥2 книг;
- для каждой книги может потребоваться on-demand materialization;
- embeddings-вызовы и токены контекста растут линейно с числом голосов и глубиной;
- мелкие локальные модели (qwen3.5:4b baseline) быстро упираются в context window.

Поэтому нельзя делать «глубокий синтез» для каждого вопроса. Нужна staged
стратегия, которая выбирает глубину под запрос и бюджет.

## Stages

### Stage 1 — retrieval-time default (in-prompt)

**Когда:** большинство вопросов, включая лёгкие сравнения («что думают авторы
о X?").

**Что происходит:**
- обычный `retrieve_context` с `max_books=15`, `max_chunks=40`;
- если в hits ≥2 разных книг — `polyphony.build_voices()` + `format_voices_block()`;
- LLM получает голоса в prompt и сам синтезирует ответ как модератор;
- **без дополнительных вызовов** кроме одного tool-loop.

**Cost:** низкий. Один retrieval pass + один LLM call.

### Stage 2 — targeted on-demand clustering (tool with `depth`)

**Когда:** запрос явно требует глубокого сравнения. Триггеры:
- ключевые слова: "сравни", "в чём различия", "противоположные взгляды",
  "синтез", "как соотносятся", "общее и различное", "дискуссия";
- cross-book voices ≥2, но ответ Stage 1 неудачен (LLM запрашивает `depth`);
- пользователь явно просит "углубиться".

**Что происходит:**
- `retrieve_chunks(cross_book=true, depth=deep)`;
- `max_books` расширяется до 8–10, `max_chunks` до 80–120;
- targeted on-demand: материализуются только выбранные книги (не вся библиотека);
- чанки группируются по голосам, LLM получает больше цитат и структурированный
  prompt с секцией "Где авторы расходятся";
- ответ содержит явную полифоническую структуру.

**Cost:** средний. Дополнительные embeddings-вызовы и on-demand fetch для
нескольких книг, но scoped.

### Stage 3 — selective precompute (lazy, consent-based backfill worker)

**Когда:** личный canon пользователя — небольшой набор книг, к которым он
обращается часто (personal engaged + small canon).

**Что происходит:**
- фоновый worker/периодическая задача строит и кэширует предвычисленные
  cross-book embeddings и topic clusters для canon books;
- это ускоряет Stage 2 для "горячих" тем;
- только с explicit consent / для личных артефактов, чтобы не гонять ресурсы
  по всей библиотеке.

**Cost:** высокий upfront, но амортизируется для частых вопросов. Требует
worker и durable queue.

## Decision rules

| Сигнал | Stage |
|--------|-------|
| Обычный вопрос, ≥2 книг в hits | Stage 1 |
| Ключевые слова глубокого сравнения | Stage 2 |
| Stage 1 не дал уверенного синтеза | Stage 2 |
| Книги в личном canon, частые вопросы | Stage 3 (background) |

## Implementation notes

- `SynthesisPlanner` — pure function, решает stage/depth по запросу и voices.
- `retrieve_context` принимает `depth` и корректирует `max_books/max_chunks`.
- `retrieve_chunks` tool с параметром `depth`.
- `SynthesisResult` — структурированный ответ с `summary`, `voices`,
  `divergences`, `suggested_actions`.
- Observability: в `retrieval_trace` фиксируется `synthesis_stage` и
  `depth_requested`.

## Privacy / safety

- Никогда не материализуем книги без явного запроса (Stage 2) или consent
  (Stage 3).
- Голоса всегда атрибутированы (E.2).
- Оценка cost/latency пишется в `TurnMetrics`.
