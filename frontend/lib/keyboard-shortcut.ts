export function isApplePlatform(
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  platform = typeof navigator === 'undefined' ? '' : navigator.platform,
): boolean {
  return /Mac|iPhone|iPad|iPod/.test(platform) || /Mac OS X/.test(userAgent);
}

export function getSearchShortcutHint(
  userAgent?: string,
  platform?: string,
): { ariaLabel: string; visibleLabel: string } {
  if (isApplePlatform(userAgent, platform)) {
    return {
      ariaLabel: 'Открыть быстрый поиск (⌘K)',
      visibleLabel: '⌘K',
    };
  }

  return {
    ariaLabel: 'Открыть быстрый поиск (Ctrl+K)',
    visibleLabel: 'Ctrl+K',
  };
}
