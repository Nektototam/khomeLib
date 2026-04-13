'use client';

import { useMemo, useState } from 'react';

import { chatAboutContentItem } from '@/lib/api/ai';
import type { AiChatResponse } from '@/lib/types/ai';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

type ContentItemAiPanelProps = {
  contentItemId: string;
  title: string;
};

export function ContentItemAiPanel({ contentItemId, title }: ContentItemAiPanelProps) {
  const [message, setMessage] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState<AiChatResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const trimmedMessage = message.trim();
  const canSubmit = trimmedMessage.length > 0 && !isSubmitting;
  const sourceSummary = useMemo(() => {
    if (!response || response.sources.length === 0) {
      return null;
    }

    return response.sources.map((source, index) => ({
      id: `${source.content_item_id}:${index}`,
      title: source.title,
      reason: source.reason,
      snippet: source.snippet,
    }));
  }, [response]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const nextResponse = await chatAboutContentItem(contentItemId, {
        message: trimmedMessage,
        session_id: sessionId,
      });

      setSessionId(nextResponse.session_id);
      setResponse(nextResponse);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Не удалось получить ответ Ликея по этому материалу.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="detail-copy-block stack compact-gap"
      aria-label={`Ликей о материале ${title}`}
    >
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">Ликей</span>
          <h2 className="detail-copy-heading">Спросить о материале</h2>
          <p className="detail-copy-text">
            Ликей отвечает только по доступному контексту карточки и найденным источникам. Если
            данных мало, он честно это скажет — без литературного шаманства.
          </p>
        </div>
      </div>

      <form className="stack compact-gap" onSubmit={handleSubmit}>
        <Textarea
          name="ai-question"
          value={message}
          onChange={(event) => {
            setMessage(event.currentTarget.value);
          }}
          placeholder="Например: кратко перескажи материал и назови главный тезис"
          aria-label="Вопрос к Ликею о материале"
        />

        <div className="detail-actions">
          <Button type="submit" disabled={!canSubmit}>
            {isSubmitting ? 'Ликей думает…' : 'Спросить Ликея'}
          </Button>

          {response ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setResponse(null);
                setErrorMessage(null);
              }}
            >
              Очистить ответ
            </Button>
          ) : null}
        </div>
      </form>

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertTitle>Ликей не ответил</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {response ? (
        <div className="stack compact-gap">
          <Alert variant="info">
            <AlertTitle>Ответ Ликея</AlertTitle>
            <AlertDescription>
              <p className="whitespace-pre-wrap">{response.content}</p>
            </AlertDescription>
          </Alert>

          {sourceSummary ? (
            <div className="stack compact-gap" aria-label="Источники ответа Ликея">
              <span className="detail-fact-label">Источники</span>
              <div className="grid cards">
                {sourceSummary.map((source) => (
                  <Card asChild key={source.id} className="stack compact-gap p-6">
                    <article>
                      <h3 className="card-title">{source.title}</h3>
                      <p className="muted">{source.reason}</p>
                      {source.snippet ? <p className="card-summary">{source.snippet}</p> : null}
                    </article>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
