import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

const mockExchangeSsoCode = vi.fn();
vi.mock('@/lib/api/auth', () => ({
  loginAccount: vi.fn(),
  exchangeSsoCode: (...args: unknown[]) => mockExchangeSsoCode(...args),
}));

const mockWaitForAuthenticatedSession = vi.fn();
const mockNavigateAfterAuth = vi.fn();
vi.mock('@/components/auth/post-auth-navigation', () => ({
  resolvePostAuthDestination: (returnTo: string | null, isAdmin: boolean) =>
    returnTo || (isAdmin ? '/admin' : '/'),
  waitForAuthenticatedSession: () => mockWaitForAuthenticatedSession(),
  navigateAfterAuth: (dest: string) => mockNavigateAfterAuth(dest),
}));

import { LoginForm } from '@/components/auth/login-form';
import { SsoCallback } from '@/components/auth/sso-callback';
import { SSO_RETURN_TO_STORAGE_KEY, SSO_STATE_STORAGE_KEY } from '@/lib/sso';

describe('Aristotle Pasparto SSO UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    Array.from(mockSearchParams.keys()).forEach((k) => mockSearchParams.delete(k));
    mockWaitForAuthenticatedSession.mockResolvedValue(undefined);
    mockExchangeSsoCode.mockResolvedValue({
      user: { id: 'u1', username: 'owner', is_admin: true, is_active: true, last_login_at: null },
    });
  });

  it('LoginForm hides SSO button when disabled and redirects with state when enabled', () => {
    const { rerender } = render(<LoginForm ssoEnabled={false} paspartoWebUrl="https://nektototam.ink" />);
    expect(screen.queryByRole('button', { name: 'Войти через Pasparto' })).not.toBeInTheDocument();

    mockSearchParams.set('return_to', '/books/1');
    const onRedirect = vi.fn();
    rerender(
      <LoginForm
        ssoEnabled
        paspartoWebUrl="https://nektototam.ink"
        onSsoRedirect={onRedirect}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Войти через Pasparto' }));
    const savedState = sessionStorage.getItem(SSO_STATE_STORAGE_KEY);
    expect(savedState).toBeTruthy();
    expect(sessionStorage.getItem(SSO_RETURN_TO_STORAGE_KEY)).toBe('/books/1');
    expect(onRedirect).toHaveBeenCalledTimes(1);
    const target = new URL(onRedirect.mock.calls[0][0] as string);
    expect(`${target.origin}${target.pathname}`).toBe('https://nektototam.ink/sso/authorize');
    expect(target.searchParams.get('app')).toBe('aristotle');
    expect(target.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/auth/sso`);
    expect(target.searchParams.get('state')).toBe(savedState);
  });

  it('SsoCallback exchanges code on IdP-initiated launch without state', async () => {
    sessionStorage.setItem(SSO_STATE_STORAGE_KEY, 'stale-state');
    mockSearchParams.set('code', 'idp-code-1234567890');

    render(<SsoCallback paspartoWebUrl="https://nektototam.ink" />);

    await waitFor(() => {
      expect(mockExchangeSsoCode).toHaveBeenCalledWith('idp-code-1234567890');
      expect(mockNavigateAfterAuth).toHaveBeenCalledWith('/admin');
    });
    expect(sessionStorage.getItem(SSO_STATE_STORAGE_KEY)).toBeNull();
  });

  it('SsoCallback exchanges code when SP state matches and restores return_to', async () => {
    sessionStorage.setItem(SSO_STATE_STORAGE_KEY, 'state-ok');
    sessionStorage.setItem(SSO_RETURN_TO_STORAGE_KEY, '/library');
    mockSearchParams.set('code', 'sp-code-1234567890');
    mockSearchParams.set('state', 'state-ok');

    render(<SsoCallback paspartoWebUrl="https://nektototam.ink" />);

    await waitFor(() => {
      expect(mockExchangeSsoCode).toHaveBeenCalledWith('sp-code-1234567890');
      expect(mockNavigateAfterAuth).toHaveBeenCalledWith('/library');
    });
  });

  it('SsoCallback rejects mismatched state without calling exchange', async () => {
    sessionStorage.setItem(SSO_STATE_STORAGE_KEY, 'expected-state');
    mockSearchParams.set('code', 'sp-code-1234567890');
    mockSearchParams.set('state', 'wrong-state');

    render(<SsoCallback paspartoWebUrl="https://nektototam.ink" />);

    expect(
      await screen.findByText(/Не удалось подтвердить состояние запроса/i),
    ).toBeInTheDocument();
    expect(mockExchangeSsoCode).not.toHaveBeenCalled();
  });

  it('SsoCallback shows fallback actions on missing code or exchange error', async () => {
    const { unmount } = render(<SsoCallback paspartoWebUrl="https://nektototam.ink" />);
    expect(await screen.findByText(/Код авторизации Pasparto не передан/i)).toBeInTheDocument();
    unmount();

    mockSearchParams.set('code', 'bad-code-12345678');
    mockExchangeSsoCode.mockRejectedValue(new Error('Код истёк'));
    render(<SsoCallback paspartoWebUrl="https://nektototam.ink" />);

    expect(await screen.findByText('Код истёк')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить через Pasparto' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Войти по логину и паролю' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
