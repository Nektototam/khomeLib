import React from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoginForm } from '@/components/auth/login-form';
import { RegistrationForm } from '@/components/auth/registration-form';

const {
  loginAccountMock,
  registerAccountMock,
  navigateAfterAuthMock,
  searchParamsGetMock,
  waitForAuthenticatedSessionMock,
} = vi.hoisted(() => ({
  loginAccountMock: vi.fn(),
  registerAccountMock: vi.fn(),
  navigateAfterAuthMock: vi.fn(),
  searchParamsGetMock: vi.fn(),
  waitForAuthenticatedSessionMock: vi.fn(),
}));

vi.mock('next/navigation', async () => {
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');

  return {
    ...actual,
    useSearchParams: vi.fn(() => ({
      get: searchParamsGetMock,
    })),
  };
});

vi.mock('@/lib/api/auth', () => ({
  loginAccount: loginAccountMock,
  registerAccount: registerAccountMock,
}));

vi.mock('@/components/auth/post-auth-navigation', async () => {
  const actual = await vi.importActual<typeof import('@/components/auth/post-auth-navigation')>(
    '@/components/auth/post-auth-navigation',
  );

  return {
    ...actual,
    navigateAfterAuth: navigateAfterAuthMock,
    waitForAuthenticatedSession: waitForAuthenticatedSessionMock,
  };
});

describe('auth form navigation', () => {
  afterEach(() => {
    vi.clearAllMocks();
    searchParamsGetMock.mockReturnValue(null);
    waitForAuthenticatedSessionMock.mockResolvedValue(undefined);
  });

  it('navigates to return_to after successful login via full-page navigation helper', async () => {
    searchParamsGetMock.mockImplementation((key: string) =>
      key === 'return_to' ? '/catalog' : null,
    );
    loginAccountMock.mockResolvedValue({
      user: {
        id: 'user-1',
        username: 'reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
    });

    render(React.createElement(LoginForm));

    fireEvent.change(screen.getByRole('textbox', { name: 'Логин' }), {
      target: { value: 'reader' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), {
      target: { value: 'supersecret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => {
      expect(loginAccountMock).toHaveBeenCalledWith({
        username: 'reader',
        password: 'supersecret',
      });
    });

    expect(waitForAuthenticatedSessionMock).toHaveBeenCalledTimes(1);
    expect(navigateAfterAuthMock).toHaveBeenCalledWith('/catalog');
  });

  it('navigates to the default non-admin destination after successful registration', async () => {
    registerAccountMock.mockResolvedValue({
      user: {
        id: 'user-2',
        username: 'new-reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
    });

    render(React.createElement(RegistrationForm));

    fireEvent.change(screen.getByRole('textbox', { name: 'Логин' }), {
      target: { value: 'new-reader' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), {
      target: { value: 'supersecret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    await waitFor(() => {
      expect(registerAccountMock).toHaveBeenCalledWith({
        username: 'new-reader',
        password: 'supersecret',
      });
    });

    expect(waitForAuthenticatedSessionMock).toHaveBeenCalledTimes(1);
    expect(navigateAfterAuthMock).toHaveBeenCalledWith('/');
  });

  it('shows a visible error when login succeeds but the session is still unavailable', async () => {
    loginAccountMock.mockResolvedValue({
      user: {
        id: 'user-1',
        username: 'reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
    });
    waitForAuthenticatedSessionMock.mockRejectedValue(
      new Error('Логин принят, но браузер не подтвердил сессию.'),
    );

    render(React.createElement(LoginForm));

    fireEvent.change(screen.getByRole('textbox', { name: 'Логин' }), {
      target: { value: 'reader' },
    });
    fireEvent.change(screen.getByLabelText('Пароль'), {
      target: { value: 'supersecret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    expect(
      await screen.findByText('Логин принят, но браузер не подтвердил сессию.'),
    ).toBeInTheDocument();
    expect(navigateAfterAuthMock).not.toHaveBeenCalled();
  });

  it('surfaces schema errors on the labelled fields without submitting', async () => {
    render(React.createElement(LoginForm));

    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Введите логин')).toBeInTheDocument();
    expect(screen.getByText('Пароль должен содержать минимум 8 символов')).toBeInTheDocument();
    expect(loginAccountMock).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Логин' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('aria-invalid', 'true');
  });
});
