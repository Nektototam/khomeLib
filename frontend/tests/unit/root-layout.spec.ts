import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { getCurrentSessionUserMock } = vi.hoisted(() => ({
  getCurrentSessionUserMock: vi.fn(),
}));

const { getAppVersionLabelMock } = vi.hoisted(() => ({
  getAppVersionLabelMock: vi.fn(),
}));

const { usePathnameMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(),
}));

vi.mock('next/navigation', async () => {
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');
  return {
    ...actual,
    usePathname: usePathnameMock,
    useRouter: vi.fn(() => ({
      refresh: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
    })),
    useSearchParams: vi.fn(() => new URLSearchParams()),
  };
});

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser: getCurrentSessionUserMock,
}));

vi.mock('@/lib/app-version', () => ({
  getAppVersionLabel: getAppVersionLabelMock,
}));

import RootLayout from '@/app/layout';

describe('root layout', () => {
  it('wraps pages in a mode-aware shell without a marketing footer', async () => {
    getCurrentSessionUserMock.mockResolvedValue(null);
    getAppVersionLabelMock.mockReturnValue('v0.9.6');
    usePathnameMock.mockReturnValue('/');

    const layout = await RootLayout({
      children: createElement('div', null, 'chat page'),
    });

    render(createElement('div', null, layout.props.children.props.children));

    expect(screen.getByText('chat page')).toBeInTheDocument();
    expect(document.querySelector('[data-shell="companion"]')).not.toBeNull();
    expect(screen.queryByRole('contentinfo', { name: 'Подвал приложения' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Аристотель — на главную' })).toHaveAttribute('href', '/');
  });
});
