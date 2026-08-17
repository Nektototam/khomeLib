export type SseEvent = {
  event: string;
  data: unknown;
};

export function parseSseBlock(block: string): SseEvent | null {
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return {
    event: eventName,
    data: JSON.parse(dataLines.join('\n')),
  };
}

export function splitSseBuffer(buffer: string): { frames: string[]; rest: string } {
  const parts = buffer.split('\n\n');
  return {
    frames: parts.slice(0, -1),
    rest: parts.at(-1) ?? '',
  };
}
