'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Headphones } from 'lucide-react';

import type { ReaderPreferencesV1 } from '@/lib/types/personalization';

import { getThemePalette } from './foliate-config';

export type PlainTextSelectionEvent = {
  text: string;
  label: string;
  cfi: null;
};

type PlainTextReaderCanvasProps = Readonly<{
  text: string;
  language?: string | null;
  preferences: ReaderPreferencesV1;
  initialFraction: number | null;
  activeTtsParagraphIdx?: number | null;
  ttsEnabled?: boolean;
  onListenFromParagraph?: (paragraphIdx: number, excerpt: string) => void;
  onProgressChange: (fraction: number, placeLabel: string) => void;
  onSelectionChange: (selection: PlainTextSelectionEvent | null) => void;
}>;

const FONT_FAMILIES = {
  serif: "Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', serif",
  sans: "'Segoe UI', 'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
} as const;

const FONT_SIZES = {
  compact: '1rem',
  default: '1.1rem',
  relaxed: '1.25rem',
} as const;

const LINE_HEIGHTS = {
  compact: 1.6,
  normal: 1.8,
  relaxed: 2.0,
} as const;

const MAX_WIDTHS = {
  narrow: '58ch',
  standard: '68ch',
  wide: '82ch',
} as const;

function buildQuotePreview(raw: string, maxLength = 140): string {
  const normalized = raw.replaceAll(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export function PlainTextReaderCanvas({
  text,
  language,
  preferences,
  initialFraction,
  activeTtsParagraphIdx = null,
  ttsEnabled = false,
  onListenFromParagraph,
  onProgressChange,
  onSelectionChange,
}: PlainTextReaderCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const paragraphRefs = useRef<Map<number, HTMLParagraphElement>>(new Map());
  const didRestoreRef = useRef(false);

  const paragraphs = useMemo(() => {
    return text
      .split(/\n{2,}/)
      .map((chunk) => chunk.trim())
      .filter(Boolean);
  }, [text]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || didRestoreRef.current) {
      return;
    }
    didRestoreRef.current = true;

    if (initialFraction && initialFraction > 0 && initialFraction < 1) {
      const scrollable = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = Math.round(scrollable * initialFraction);
    }
  }, [initialFraction, paragraphs.length]);

  useEffect(() => {
    if (activeTtsParagraphIdx === null || activeTtsParagraphIdx === undefined) {
      return;
    }
    const target = paragraphRefs.current.get(activeTtsParagraphIdx);
    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }
    const reducedMotion = globalThis.window?.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    target.scrollIntoView({
      block: 'center',
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [activeTtsParagraphIdx]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) {
        return;
      }
      rafId = globalThis.requestAnimationFrame(() => {
        rafId = 0;
        const scrollable = Math.max(1, el.scrollHeight - el.clientHeight);
        const fraction = Math.min(1, Math.max(0, el.scrollTop / scrollable));
        onProgressChange(fraction, 'Полный текст');
      });
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (rafId) {
        globalThis.cancelAnimationFrame(rafId);
      }
    };
  }, [onProgressChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const handleSelection = () => {
      const selection = globalThis.window?.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        onSelectionChange(null);
        return;
      }

      const range = selection.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) {
        return;
      }

      const selectedText = selection.toString().replaceAll(/\s+/g, ' ').trim();
      if (selectedText.length < 2) {
        onSelectionChange(null);
        return;
      }

      onSelectionChange({
        text: selectedText,
        label: buildQuotePreview(selectedText),
        cfi: null,
      });
    };

    el.addEventListener('mouseup', handleSelection);
    el.addEventListener('touchend', handleSelection);
    return () => {
      el.removeEventListener('mouseup', handleSelection);
      el.removeEventListener('touchend', handleSelection);
    };
  }, [onSelectionChange]);

  const palette = getThemePalette(preferences.theme);

  return (
    <div
      ref={containerRef}
      lang={language?.trim() || undefined}
      className="h-full w-full overflow-y-auto overscroll-contain px-5 py-7 sm:px-10"
      style={{
        background: palette.background,
        color: palette.foreground,
      }}
    >
      <article
        className="mx-auto space-y-4"
        style={{
          fontFamily: FONT_FAMILIES[preferences.font_family],
          fontSize: FONT_SIZES[preferences.text_scale],
          lineHeight: LINE_HEIGHTS[preferences.line_height],
          maxWidth: MAX_WIDTHS[preferences.content_width],
        }}
      >
        {paragraphs.map((paragraph, index) => {
          const isTtsActive = activeTtsParagraphIdx === index;
          return (
            <div key={`p-${index}`} className="group relative">
              <p
                ref={(node) => {
                  if (node) {
                    paragraphRefs.current.set(index, node);
                  } else {
                    paragraphRefs.current.delete(index);
                  }
                }}
                data-tts-paragraph-idx={index}
                data-tts-active={isTtsActive ? 'true' : undefined}
                className={`m-0 whitespace-pre-wrap rounded-md border-l-2 py-0.5 pl-3 pr-9 transition-colors duration-150 ${
                  isTtsActive
                    ? 'border-[var(--accent)] bg-[rgba(47,111,94,0.12)]'
                    : 'border-transparent'
                }`}
              >
                {paragraph}
              </p>
              {ttsEnabled && onListenFromParagraph ? (
                <button
                  type="button"
                  aria-label="Слушать с этого места"
                  title="Слушать с этого места"
                  onClick={() => onListenFromParagraph(index, paragraph.slice(0, 200))}
                  className="absolute top-0.5 right-0 flex h-8 w-8 items-center justify-center rounded-md text-[var(--muted)] opacity-0 transition-opacity duration-150 hover:bg-[rgba(47,111,94,0.12)] hover:text-[var(--accent-strong)] focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Headphones className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          );
        })}
      </article>
    </div>
  );
}
