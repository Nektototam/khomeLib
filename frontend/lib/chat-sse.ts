import { createParser, type EventSourceMessage } from 'eventsource-parser';

export type SseEvent = {
  event: string;
  data: unknown;
};

function decodeSseMessage(message: EventSourceMessage): SseEvent | null {
  if (!message.data) {
    return null;
  }

  let parsedData: unknown;
  try {
    parsedData = JSON.parse(message.data);
  } catch {
    return null;
  }

  return {
    event: message.event ?? 'message',
    data: parsedData,
  };
}

export function createSseEventParser(onEvent: (event: SseEvent) => void) {
  return createParser({
    onEvent(message) {
      const decoded = decodeSseMessage(message);
      if (decoded) {
        onEvent(decoded);
      }
    },
  });
}

export function parseSseBlock(block: string): SseEvent | null {
  let result: SseEvent | null = null;
  const parser = createSseEventParser((event) => {
    result = event;
  });
  parser.feed(`${block}\n\n`);
  return result;
}
