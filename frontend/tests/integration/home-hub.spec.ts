import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listContentItems } = vi.hoisted(() => ({
  listContentItems: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  listContentItems,
}));

import HomePage from '@/app/page';

describe('home hub', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders hub entry points and routes users into catalog mode', async () => {
    listContentItems.mockResolvedValue({
      items: [],
      total: 4686,
      limit: 1,
      offset: 0,
    });

    render(await HomePage());

    expect(
      screen.getByRole('heading', { name: 'Домашняя библиотека без бесконечной ленты' }),
    ).toBeInTheDocument();
    expect(screen.getByText('4686 записей в корпусе')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть каталог' })).toHaveAttribute('href', '/catalog');
    expect(screen.getByRole('link', { name: 'Перейти в explorer' })).toHaveAttribute('href', '/catalog');
  });
});
