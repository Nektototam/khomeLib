export type ShellVariant = 'companion' | 'library' | 'reader' | 'operator';

const READER_PATH = /^\/items\/[^/]+\/read(?:\/|$)/;

export function getShellVariant(pathname: string): ShellVariant {
  if (pathname === '/' || pathname === '/chat' || pathname.startsWith('/chat/')) {
    return 'companion';
  }

  if (READER_PATH.test(pathname)) {
    return 'reader';
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'operator';
  }

  return 'library';
}

