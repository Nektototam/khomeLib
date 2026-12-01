import { describe, expect, it } from 'vitest';

import { sanitizeReaderHtml } from '@/lib/sanitize-reader-html';

describe('sanitizeReaderHtml', () => {
  it('preserves legitimate FB2 rich HTML structure and attributes', () => {
    const input =
      '<div class="fb2-body"><section id="fb2-section-1" class="fb2-section fb2-depth-1">' +
      '<h2 class="fb2-title">Глава 1</h2>' +
      '<p>Текст с <strong>жирным</strong>, <em>курсивом</em> и <code>кодом</code>.<br />' +
      '<span class="fb2-spacer" aria-hidden="true"></span></p>' +
      '</section></div>';

    const output = sanitizeReaderHtml(input);
    expect(output).toContain('<section id="fb2-section-1" class="fb2-section fb2-depth-1">');
    expect(output).toContain('<h2 class="fb2-title">Глава 1</h2>');
    expect(output).toContain('<strong>жирным</strong>');
    expect(output).toContain('<em>курсивом</em>');
    expect(output).toContain('aria-hidden="true"');
  });

  it('strips scripts, event handlers, inline styles, iframes, svgs, and links', () => {
    const input =
      '<section id="s1" onclick="alert(1)" style="color:red">' +
      '<script>alert(2)</script>' +
      '<svg onload="alert(3)"><circle /></svg>' +
      '<img src="x" onerror="alert(4)" />' +
      '<iframe src="https://evil.example"></iframe>' +
      '<a href="javascript:alert(5)">click</a>' +
      '<p>Безопасный абзац</p>' +
      '</section>';

    const output = sanitizeReaderHtml(input);
    expect(output).not.toContain('script');
    expect(output).not.toContain('onclick');
    expect(output).not.toContain('onload');
    expect(output).not.toContain('onerror');
    expect(output).not.toContain('style=');
    expect(output).not.toContain('<svg');
    expect(output).not.toContain('<img');
    expect(output).not.toContain('<iframe');
    expect(output).not.toContain('<a ');
    expect(output).not.toContain('javascript:');
    expect(output).toContain('<p>Безопасный абзац</p>');
  });
});
