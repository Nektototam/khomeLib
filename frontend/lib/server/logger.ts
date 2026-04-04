type LogLevel = 'info' | 'warn' | 'error';

type LogMetadata = Record<string, unknown>;

function serializeError(error: unknown): Record<string, unknown> | undefined {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  if (error === undefined) {
    return undefined;
  }

  return {
    value: String(error),
  };
}

function emit(level: LogLevel, message: string, metadata?: LogMetadata): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    component: 'frontend',
    message,
    ...(metadata ?? {}),
  };
  const serialized = JSON.stringify(payload);

  if (level === 'error') {
    console.error(serialized);
    return;
  }

  if (level === 'warn') {
    console.warn(serialized);
    return;
  }

  console.info(serialized);
}

export function logServerInfo(message: string, metadata?: LogMetadata): void {
  emit('info', message, metadata);
}

export function logServerWarn(message: string, metadata?: LogMetadata): void {
  emit('warn', message, metadata);
}

export function logServerError(
  message: string,
  error?: unknown,
  metadata?: LogMetadata,
): void {
  emit('error', message, {
    ...(metadata ?? {}),
    error: serializeError(error),
  });
}
