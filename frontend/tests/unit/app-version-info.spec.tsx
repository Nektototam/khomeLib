import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { AppShell } from '@/components/app/app-shell';
import { AppVersionDialog } from '@/components/app/app-version-info';
import {
  extractCoreVersion,
  formatVersionDiagnostic,
  hasVersionMismatch,
  normalizeVersion,
  resetAristotleHealthCacheForTests,
} from '@/lib/version-info';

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
  };
});

describe('aristotle version-info helpers', () => {
  it('normalizes version labels and strips build metadata for comparisons', () => {
    expect(normalizeVersion('v1.5.0')).toBe('1.5.0');
    expect(normalizeVersion('V1.5.0+abc1234')).toBe('1.5.0+abc1234');
    expect(normalizeVersion('  ')).toBeNull();
    expect(extractCoreVersion('v1.5.0+abc1234')).toBe('1.5.0');
    expect(extractCoreVersion('1.4.2')).toBe('1.4.2');
    expect(hasVersionMismatch('v1.5.0+abc1234', '1.5.0')).toBe(false);
    expect(hasVersionMismatch('v1.5.0', '1.4.2')).toBe(true);
    expect(hasVersionMismatch('v1.5.0', null)).toBe(false);
    expect(formatVersionDiagnostic('v1.5.0', '1.5.0')).toBe(
      'Aristotle Web: v1.5.0\nAristotle API: v1.5.0',
    );
  });
});

describe('AppVersionDialog', () => {
  const originalFetch = globalThis.fetch;
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    resetAristotleHealthCacheForTests();
    usePathnameMock.mockReturnValue('/catalog');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
  });

  it('renders matching Web and API versions without mismatch warning', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', version: '1.5.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<AppVersionDialog open onOpenChange={() => {}} appVersionLabel="v1.5.0" />);

    expect(screen.getByText('О приложении')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('v1.5.0')).toHaveLength(2);
    });
    expect(screen.queryByText('Доступно обновление')).not.toBeInTheDocument();
  });

  it('shows mismatch warning and reload action when versions differ', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', version: '1.6.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<AppVersionDialog open onOpenChange={() => {}} appVersionLabel="v1.5.0" />);

    await waitFor(() => {
      expect(screen.getByText('Доступно обновление')).toBeInTheDocument();
    });
    expect(screen.getByText('v1.6.0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обновить' })).toBeInTheDocument();
  });

  it('shows unavailable state when the internal health proxy returns 502', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 502 }));

    render(<AppVersionDialog open onOpenChange={() => {}} appVersionLabel="v1.5.0" />);

    await waitFor(() => {
      expect(screen.getByText('Недоступен')).toBeInTheDocument();
    });
  });

  it('copies formatted diagnostic text to clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', version: '1.5.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<AppVersionDialog open onOpenChange={() => {}} appVersionLabel="v1.5.0" />);

    await waitFor(() => {
      expect(screen.getAllByText('v1.5.0')).toHaveLength(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Скопировать' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('Aristotle Web: v1.5.0\nAristotle API: v1.5.0');
    });
    expect(screen.getByText('Скопировано')).toBeInTheDocument();
  });

  it('opens AppVersionDialog from AppShell brand button and AccountMenu', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', version: '1.5.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AppShell currentUser={null} appVersionLabel="v1.5.0">
        <div>catalog</div>
      </AppShell>,
    );

    const triggers = screen.getAllByRole('button', {
      name: 'Версия приложения v1.5.0. Открыть сведения о сборке',
    });
    expect(triggers.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(triggers[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));

    const accountBtn = screen.getByRole('button', { name: 'Открыть меню аккаунта' });
    accountBtn.focus();
    fireEvent.keyDown(accountBtn, { key: 'ArrowDown' });

    const aboutItem = await screen.findByRole('menuitem', { name: /О приложении/i });
    fireEvent.click(aboutItem);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
