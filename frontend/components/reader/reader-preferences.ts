import type {
  ReaderContentWidth,
  ReaderFontFamily,
  ReaderLineHeight,
  ReaderPreferencesV1,
  ReaderTextScale,
  ReaderTheme,
} from '@/lib/types/personalization';

const READER_PREFERENCES_V1_KEY = 'reader_preferences_v1';

const READER_THEME_VALUES = ['light', 'sepia', 'dark'] as const;
const READER_FONT_FAMILY_VALUES = ['serif', 'sans'] as const;
const READER_TEXT_SCALE_VALUES = ['compact', 'default', 'relaxed'] as const;
const READER_LINE_HEIGHT_VALUES = ['compact', 'normal', 'relaxed'] as const;
const READER_CONTENT_WIDTH_VALUES = ['narrow', 'standard', 'wide'] as const;

export const DEFAULT_READER_PREFERENCES_V1: ReaderPreferencesV1 = {
  theme: 'light',
  font_family: 'serif',
  text_scale: 'default',
  line_height: 'normal',
  content_width: 'standard',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReaderPreferenceValue<TValue extends string>(
  value: unknown,
  allowedValues: readonly TValue[],
): value is TValue {
  return typeof value === 'string' && allowedValues.includes(value as TValue);
}

function coerceReaderTheme(value: unknown, fallback: ReaderTheme): ReaderTheme {
  return isReaderPreferenceValue(value, READER_THEME_VALUES) ? value : fallback;
}

function coerceReaderFontFamily(
  value: unknown,
  fallback: ReaderFontFamily,
): ReaderFontFamily {
  return isReaderPreferenceValue(value, READER_FONT_FAMILY_VALUES) ? value : fallback;
}

function coerceReaderTextScale(value: unknown, fallback: ReaderTextScale): ReaderTextScale {
  return isReaderPreferenceValue(value, READER_TEXT_SCALE_VALUES) ? value : fallback;
}

function coerceReaderLineHeight(
  value: unknown,
  fallback: ReaderLineHeight,
): ReaderLineHeight {
  return isReaderPreferenceValue(value, READER_LINE_HEIGHT_VALUES) ? value : fallback;
}

function coerceReaderContentWidth(
  value: unknown,
  fallback: ReaderContentWidth,
): ReaderContentWidth {
  return isReaderPreferenceValue(value, READER_CONTENT_WIDTH_VALUES) ? value : fallback;
}

export function normalizeReaderPreferencesV1(
  value: unknown,
  fallbackPreferences: Partial<ReaderPreferencesV1> | null = null,
): ReaderPreferencesV1 {
  const rawViewPreferences = isRecord(value) ? value : {};
  const rawCanonicalPreferences = isRecord(rawViewPreferences[READER_PREFERENCES_V1_KEY])
    ? rawViewPreferences[READER_PREFERENCES_V1_KEY]
    : {};

  return {
    theme: coerceReaderTheme(
      rawCanonicalPreferences.theme ?? rawViewPreferences.theme ?? fallbackPreferences?.theme,
      DEFAULT_READER_PREFERENCES_V1.theme,
    ),
    font_family: coerceReaderFontFamily(
      rawCanonicalPreferences.font_family ??
        rawViewPreferences.font_family ??
        fallbackPreferences?.font_family,
      DEFAULT_READER_PREFERENCES_V1.font_family,
    ),
    text_scale: coerceReaderTextScale(
      rawCanonicalPreferences.text_scale ??
        rawViewPreferences.text_scale ??
        fallbackPreferences?.text_scale,
      DEFAULT_READER_PREFERENCES_V1.text_scale,
    ),
    line_height: coerceReaderLineHeight(
      rawCanonicalPreferences.line_height ??
        rawViewPreferences.line_height ??
        fallbackPreferences?.line_height,
      DEFAULT_READER_PREFERENCES_V1.line_height,
    ),
    content_width: coerceReaderContentWidth(
      rawCanonicalPreferences.content_width ??
        rawViewPreferences.content_width ??
        fallbackPreferences?.content_width,
      DEFAULT_READER_PREFERENCES_V1.content_width,
    ),
  };
}

export function resolveEffectiveReaderPreferencesV1(
  currentViewPreferences: unknown,
  latestUserDefaults: Partial<ReaderPreferencesV1> | null = null,
): ReaderPreferencesV1 {
  return normalizeReaderPreferencesV1(currentViewPreferences, latestUserDefaults);
}

export function mergeReaderPreferencesIntoViewPreferences(
  viewPreferences: Record<string, unknown>,
  preferences: ReaderPreferencesV1,
): Record<string, unknown> {
  return {
    ...viewPreferences,
    [READER_PREFERENCES_V1_KEY]: {
      theme: preferences.theme,
      font_family: preferences.font_family,
      text_scale: preferences.text_scale,
      line_height: preferences.line_height,
      content_width: preferences.content_width,
    },
  };
}

export function areReaderPreferencesEqual(
  left: ReaderPreferencesV1,
  right: ReaderPreferencesV1,
): boolean {
  return (
    left.theme === right.theme &&
    left.font_family === right.font_family &&
    left.text_scale === right.text_scale &&
    left.line_height === right.line_height &&
    left.content_width === right.content_width
  );
}
