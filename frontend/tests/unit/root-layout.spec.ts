import { createElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { getCurrentSessionUserMock } = vi.hoisted(() => ({
  getCurrentSessionUserMock: vi.fn(),
}));

const { getAppVersionLabelMock } = vi.hoisted(() => ({
  getAppVersionLabelMock: vi.fn(),
}));

vi.mock('@/components/app/app-nav', () => ({
  AppNav: () => createElement('nav', { 'aria-label': 'Основная навигация' }, 'Навигация'),
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser: getCurrentSessionUserMock,
}));

vi.mock('@/lib/app-version', () => ({
  getAppVersionLabel: getAppVersionLabelMock,
}));

import RootLayout from '@/app/layout';

describe('root layout', () => {
  it('renders a branded footer that explains the application context', async () => {
    getCurrentSessionUserMock.mockResolvedValue(null);
    getAppVersionLabelMock.mockReturnValue('v0.9.6');

    const layout = await RootLayout({
      children: createElement('div', null, 'reader page'),
    });

    render(layout.props.children.props.children);

    const footer = screen.getByRole('contentinfo', { name: 'Подвал приложения' });

    expect(within(footer).getByText('Аристотель')).toBeInTheDocument();
    expect(
      within(footer).getByText('Локальная библиотека для чтения, каталога и semantic-поиска.'),
    ).toBeInTheDocument();
    expect(within(footer).getByText('v0.9.6')).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Каталог' })).toHaveAttribute(
      'href',
      '/catalog',
    );
    expect(within(footer).getByRole('link', { name: 'Ликей' })).toHaveAttribute(
      'href',
      '/lyceum',
    );
  });
});
