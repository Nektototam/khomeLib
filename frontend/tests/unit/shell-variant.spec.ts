import { describe, expect, it } from 'vitest';

import { getShellVariant } from '@/lib/shell';

describe('getShellVariant', () => {
  it('treats the chat surfaces as the companion shell', () => {
    expect(getShellVariant('/')).toBe('companion');
    expect(getShellVariant('/chat')).toBe('companion');
    expect(getShellVariant('/chat/ignored')).toBe('companion');
  });

  it('treats the book reader as a collapsed reading shell', () => {
    expect(getShellVariant('/items/book-1/read')).toBe('reader');
    expect(getShellVariant('/items/book-1/read/')).toBe('reader');
  });

  it('treats admin routes as the operator shell', () => {
    expect(getShellVariant('/admin')).toBe('operator');
    expect(getShellVariant('/admin/scan-jobs')).toBe('operator');
    expect(getShellVariant('/admin/scan-jobs/job-1')).toBe('operator');
  });

  it('uses the library shell for catalog, cards and personal surfaces', () => {
    expect(getShellVariant('/catalog')).toBe('library');
    expect(getShellVariant('/items/book-1')).toBe('library');
    expect(getShellVariant('/me')).toBe('library');
    expect(getShellVariant('/lyceum')).toBe('library');
    expect(getShellVariant('/home')).toBe('library');
    expect(getShellVariant('/login')).toBe('library');
  });
});
