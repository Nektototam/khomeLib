export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class AuthRequiredError extends ApiError {
  constructor(
    status: number = 401,
    message: string = 'Сессия истекла или была отозвана. Войдите снова.',
    public readonly returnTo?: string,
  ) {
    super(status, message);
    this.name = 'AuthRequiredError';
  }
}

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';

export function isAuthErrorStatus(status: number): boolean {
  return status === 401 || status === 403;
}

export function getApiBaseUrl(): string {
  const serverBaseUrl = typeof window === 'undefined' ? process.env.API_BASE_URL : undefined;
  return (serverBaseUrl ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL).replace(
    /\/$/,
    '',
  );
}

export function getBrowserApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL).replace(/\/$/, '');
}

function getBrowserReturnTo(): string | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }

  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}` || '/';
}

export function buildLoginHref(returnTo?: string): string {
  if (!returnTo || returnTo === '/login') {
    return '/login';
  }

  const searchParams = new URLSearchParams({ return_to: returnTo });
  return `/login?${searchParams.toString()}`;
}

export function buildRegisterHref(returnTo?: string): string {
  if (!returnTo || returnTo === '/register' || returnTo === '/login') {
    return '/register';
  }

  const searchParams = new URLSearchParams({ return_to: returnTo });
  return `/register?${searchParams.toString()}`;
}

export function redirectToLogin(returnTo?: string): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.location.assign(buildLoginHref(returnTo ?? getBrowserReturnTo()));
}

function getApiUnavailableMessage(): string {
  return 'API временно недоступен. Проверьте, что backend запущен и NEXT_PUBLIC_API_BASE_URL настроен корректно.';
}

function rethrowAuthenticatedApiError(error: unknown): never {
  if (error instanceof ApiError && isAuthErrorStatus(error.status)) {
    throw new AuthRequiredError(
      error.status,
      'Сессия истекла или была отозвана. Войдите снова.',
      getBrowserReturnTo(),
    );
  }

  throw error;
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
    let code: string | undefined;
    let details: Record<string, unknown> | undefined;
    try {
      const payload = (await response.json()) as {
        detail?: string;
        error?: { code?: string; message?: string; details?: Record<string, unknown> };
      };
      message = payload.error?.message ?? payload.detail ?? message;
      code = payload.error?.code;
      details = payload.error?.details;
    } catch {
      // noop
    }
    throw new ApiError(response.status, message, code, details);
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

export async function fetchAuthenticatedApi<T>(path: string, init?: RequestInit): Promise<T> {
  return fetchAuthenticatedApiByUrl<T>(`${getApiBaseUrl()}${path}`, init);
}

export async function fetchAuthenticatedApiByUrl<T>(url: string, init?: RequestInit): Promise<T> {
  try {
    return await fetchJson<T>(url, init);
  } catch (error) {
    rethrowAuthenticatedApiError(error);
  }
}
