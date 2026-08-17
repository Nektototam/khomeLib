import { describe, expect, it } from 'vitest';

import { parseSseBlock, splitSseBuffer } from '@/lib/chat-sse';

describe('chat SSE framing', () => {
  it('parses a token frame', () => {
    expect(parseSseBlock('event: token\ndata: {"text":"Привет"}')).toEqual({
      event: 'token',
      data: { text: 'Привет' },
    });
  });

  it('splits a buffer into complete frames', () => {
    expect(splitSseBuffer('event: token\ndata: {"text":"а"}\n\nevent: token\ndata: {"text":"б"}\n\nevent: don')).toEqual({
      frames: ['event: token\ndata: {"text":"а"}', 'event: token\ndata: {"text":"б"}'],
      rest: 'event: don',
    });
  });
});
