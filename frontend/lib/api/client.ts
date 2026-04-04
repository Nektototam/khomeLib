export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL).replace(/\/$/, '');
}

function getApiUnavailableMessage(): string {
  return 'API временно недоступен. Проверьте, что backend запущен и NEXT_PUBLIC_API_BASE_URL настроен корректно.';
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      cache: 'no-store',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, getApiUnavailableMessage());
  }

  if (!response.ok) {
    let message = `API request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: string; error?: { message?: string } };
      message = payload.error?.message ?? payload.detail ?? message;
    } catch {
      // noop
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function fetchApi<T>(path: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(`${getApiBaseUrl()}${path}`, init);
}

export async function fetchApiByUrl<T>(url: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(url, init);
}
