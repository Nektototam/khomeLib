import type {
  ReaderContentWidth,
  ReaderFontFamily,
  ReaderLineHeight,
  ReaderLocator,
  ReaderPreferencesV1,
  ReaderTextScale,
  ReaderTheme,
} from '@/lib/types/personalization';
import type { ReaderSavedPlace } from '@/lib/types/reader';

export type ReaderFlowMode = 'paginated' | 'scrolled';

export const DEFAULT_READER_FLOW_MODE: ReaderFlowMode = 'paginated';

const FOLIATE_SUPPORTED_FORMATS = new Set([
  'fb2',
  'fbz',
  'fb2.zip',
  'epub',
  'mobi',
  'azw',
  'azw3',
  'kf8',
  'cbz',
]);

const READER_FLOW_MODE_KEY = 'reader_flow_mode';
const SAVED_PLACES_KEY = 'saved_places';

export function isFoliateSupportedFormat(sourceFormat: string | null | undefined): boolean {
  if (!sourceFormat) {
    return false;
  }

  return FOLIATE_SUPPORTED_FORMATS.has(sourceFormat.trim().toLowerCase());
}

export function getExpectedFileExtension(sourceFormat: string | null | undefined): string {
  const normalized = (sourceFormat ?? '').trim().toLowerCase();
  if (!normalized) {
    return 'fb2';
  }
  return normalized.startsWith('.') ? normalized.slice(1) : normalized;
}

export function normalizeFoliateFilename(rawFilename: string, fallbackExt: string): string {
  const cleaned = rawFilename.trim();
  const safeExt = getExpectedFileExtension(fallbackExt);
  if (!cleaned) {
    return `book.${safeExt}`;
  }
  const lowerExtMatch = /(\.fb2\.zip|\.[a-z0-9]+)$/i.exec(cleaned);
  if (lowerExtMatch) {
    return `${cleaned.slice(0, lowerExtMatch.index)}${lowerExtMatch[1].toLowerCase()}`;
  }
  return `${cleaned}.${safeExt}`;
}

export function extractFlowMode(viewPreferences: Record<string, unknown> | null | undefined): ReaderFlowMode {
  const raw = viewPreferences?.[READER_FLOW_MODE_KEY];
  return raw === 'scrolled' ? 'scrolled' : DEFAULT_READER_FLOW_MODE;
}

export function mergeFlowModeIntoViewPreferences(
  viewPreferences: Record<string, unknown>,
  flow: ReaderFlowMode,
): Record<string, unknown> {
  return {
    ...viewPreferences,
    [READER_FLOW_MODE_KEY]: flow,
  };
}

export function extractSavedPlaces(
  viewPreferences: Record<string, unknown> | null | undefined,
): ReaderSavedPlace[] {
  const raw = viewPreferences?.[SAVED_PLACES_KEY];
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((item): item is ReaderSavedPlace => {
    return (
      typeof item === 'object' &&
      item !== null &&
      typeof (item as ReaderSavedPlace).id === 'string' &&
      typeof (item as ReaderSavedPlace).label === 'string'
    );
  });
}

export function mergeSavedPlacesIntoViewPreferences(
  viewPreferences: Record<string, unknown>,
  savedPlaces: ReaderSavedPlace[],
): Record<string, unknown> {
  return {
    ...viewPreferences,
    [SAVED_PLACES_KEY]: savedPlaces,
  };
}

export function resolveInitialFoliateTarget(
  locator: ReaderLocator | null | undefined,
  progressPercent: number | null | undefined,
): string | { fraction: number } | null {
  const cfi = typeof locator?.cfi === 'string' ? locator.cfi.trim() : '';
  if (cfi) {
    return cfi;
  }

  const fraction = typeof locator?.fraction === 'number' && Number.isFinite(locator.fraction)
    ? locator.fraction
    : null;
  if (fraction !== null && fraction > 0 && fraction < 1) {
    return { fraction };
  }

  if (
    typeof progressPercent === 'number' &&
    Number.isFinite(progressPercent) &&
    progressPercent > 0 &&
    progressPercent < 100
  ) {
    return { fraction: Math.min(0.999, Math.max(0, progressPercent / 100)) };
  }

  return null;
}

const THEME_PALETTE: Record<
  ReaderTheme,
  { background: string; foreground: string; muted: string; link: string; selection: string; colorScheme: string }
> = {
  light: {
    background: '#fcfaf7',
    foreground: '#231f20',
    muted: '#655d5a',
    link: '#2f6f5e',
    selection: 'rgba(47, 111, 94, 0.22)',
    colorScheme: 'light',
  },
  sepia: {
    background: '#f5ede0',
    foreground: '#342b22',
    muted: '#6c5d4d',
    link: '#7d5324',
    selection: 'rgba(132, 95, 48, 0.24)',
    colorScheme: 'light',
  },
  dark: {
    background: '#191b21',
    foreground: '#e8e4dc',
    muted: '#b2aba1',
    link: '#7db6a7',
    selection: 'rgba(125, 182, 167, 0.28)',
    colorScheme: 'dark',
  },
};

const FONT_FAMILIES: Record<ReaderFontFamily, string> = {
  serif: "Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', serif",
  sans: "'Segoe UI', 'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif",
};

const FONT_SIZES_PX: Record<ReaderTextScale, number> = {
  compact: 16,
  default: 18,
  relaxed: 21,
};

const LINE_HEIGHTS: Record<ReaderLineHeight, number> = {
  compact: 1.55,
  normal: 1.75,
  relaxed: 1.98,
};

const MAX_INLINE_SIZES_PX: Record<ReaderContentWidth, number> = {
  narrow: 600,
  standard: 720,
  wide: 880,
};

export function getThemePalette(theme: ReaderTheme) {
  return THEME_PALETTE[theme];
}

export function buildFoliateStyles(prefs: ReaderPreferencesV1): string {
  const palette = THEME_PALETTE[prefs.theme];
  const fontFamily = FONT_FAMILIES[prefs.font_family];
  const fontSizePx = FONT_SIZES_PX[prefs.text_scale];
  const lineHeight = LINE_HEIGHTS[prefs.line_height];

  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      color-scheme: ${palette.colorScheme};
      background: ${palette.background} !important;
      color: ${palette.foreground} !important;
    }
    body {
      background: transparent !important;
      color: ${palette.foreground} !important;
      font-family: ${fontFamily} !important;
      font-size: ${fontSizePx}px !important;
      line-height: ${lineHeight} !important;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    p, li, blockquote, dd, div {
      line-height: ${lineHeight};
      -webkit-hyphens: auto;
      hyphens: auto;
      -webkit-hyphenate-limit-before: 3;
      -webkit-hyphenate-limit-after: 2;
      -webkit-hyphenate-limit-lines: 2;
      orphans: 2;
      widows: 2;
    }
    p {
      text-align: justify;
    }
    h1, h2, h3, h4, h5, h6 {
      color: ${palette.foreground} !important;
      font-family: ${fontFamily} !important;
      line-height: 1.3 !important;
      hyphens: none !important;
      text-align: start;
    }
    a, a:link, a:visited {
      color: ${palette.link} !important;
    }
    blockquote {
      color: ${palette.muted} !important;
      border-inline-start: 3px solid ${palette.link};
      padding-inline-start: 1em;
      margin-inline: 0.5em;
    }
    img, svg {
      max-width: 100% !important;
      height: auto !important;
    }
    pre, code {
      white-space: pre-wrap !important;
    }
    ::selection {
      background: ${palette.selection};
    }
    [align="left"] { text-align: left !important; }
    [align="right"] { text-align: right !important; }
    [align="center"] { text-align: center !important; }
    [align="justify"] { text-align: justify !important; }
    aside[epub|type~="endnote"],
    aside[epub|type~="footnote"],
    aside[epub|type~="note"],
    aside[epub|type~="rearnote"] {
      display: none !important;
    }
  `;
}

export function applyFoliateRendererAttributes(
  renderer: HTMLElement | null | undefined,
  prefs: ReaderPreferencesV1,
  flow: ReaderFlowMode,
  isZenMode: boolean,
): void {
  if (!renderer) {
    return;
  }

  const maxInlineSize = MAX_INLINE_SIZES_PX[prefs.content_width];
  renderer.setAttribute('flow', flow);
  renderer.setAttribute('gap', flow === 'paginated' ? '5%' : '4%');
  renderer.setAttribute('margin', flow === 'paginated' ? '28px' : '24px');
  renderer.setAttribute('max-inline-size', `${maxInlineSize}px`);
  renderer.setAttribute('max-block-size', '1440px');
  // Single column keeps reading predictable on tablets and desktop; wide zen allows 2-column spread on large screens.
  const maxColumnCount =
    flow === 'paginated' && isZenMode && prefs.content_width !== 'wide' ? '2' : '1';
  renderer.setAttribute('max-column-count', maxColumnCount);
}
