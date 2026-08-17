import { describe, expect, it } from 'vitest';

import { getSearchShortcutHint, isApplePlatform } from '@/lib/keyboard-shortcut';

describe('keyboard shortcut hint', () => {
  it('uses Ctrl+K on Windows and generic user agents', () => {
    expect(isApplePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32')).toBe(false);
    expect(getSearchShortcutHint('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32')).toEqual({
      ariaLabel: 'Открыть быстрый поиск (Ctrl+K)',
      visibleLabel: 'Ctrl+K',
    });
  });

  it('uses ⌘K on Apple platforms', () => {
    expect(isApplePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel')).toBe(
      true,
    );
    expect(getSearchShortcutHint('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel')).toEqual(
      {
        ariaLabel: 'Открыть быстрый поиск (⌘K)',
        visibleLabel: '⌘K',
      },
    );
  });
});
