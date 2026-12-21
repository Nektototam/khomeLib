import { describe, expect, it } from 'vitest';

import { createSseEventParser, parseSseBlock, type SseEvent } from '@/lib/chat-sse';

describe('chat SSE parsing (eventsource-parser)', () => {
  it('parses a token frame', () => {
    expect(parseSseBlock('event: token\ndata: {"text":"Привет"}')).toEqual({
      event: 'token',
      data: { text: 'Привет' },
    });
  });

  it('handles chunk boundaries, CRLF endings, comments, and ignores malformed JSON', () => {
    const events: SseEvent[] = [];
    const parser = createSseEventParser((event) => events.push(event));

    parser.feed(': keep-alive\r\n\r\n');
    parser.feed('event: token\r\ndata: {"text":"а"}\r\n\r\nevent: token\r\n');
    parser.feed('data: {"text":"б"}\r\n\r\nevent: token\r\ndata: {bad json\r\n\r\n');

    expect(events).toEqual([
      { event: 'token', data: { text: 'а' } },
      { event: 'token', data: { text: 'б' } },
    ]);
  });
});
