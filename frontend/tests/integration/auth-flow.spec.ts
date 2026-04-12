import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getCurrentSessionUser } = vi.hoisted(() => ({
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

import RegisterPage from '@/app/register/page';

describe('auth flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the bootstrap registration journey entry points', async () => {
    getCurrentSessionUser.mockResolvedValue(null);

    render(await RegisterPage());

    expect(screen.getByRole('heading', { name: 'Создать аккаунт' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /Первый успешно зарегистрированный пользователь автоматически получает admin-права/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText('например, aristotle')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('не менее 8 символов')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Зарегистрироваться' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Уже есть аккаунт' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
