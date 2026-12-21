declare module '@/vendor/foliate-js/view.js' {
  export class ResponseError extends Error {}
  export class NotFoundError extends Error {}
  export class UnsupportedTypeError extends Error {}

  export type FoliateTocItem = {
    label: string;
    href: string | null;
    subitems?: FoliateTocItem[] | null;
  };

  export type FoliateLocation = {
    fraction: number;
    section?: { current: number; total: number };
    location?: { current: number; next: number; total: number };
    time?: { section: number; total: number };
    tocItem?: { label?: string; href?: string; id?: number } | null;
    pageItem?: { label?: string } | null;
    cfi?: string | null;
    range?: Range | null;
  };

  export type FoliateSearchExcerpt = {
    pre?: string;
    match?: string;
    post?: string;
  };

  export type FoliateSearchSubitem = {
    cfi: string;
    excerpt: FoliateSearchExcerpt;
  };

  export type FoliateSearchResult =
    | 'done'
    | { progress: number }
    | { label: string; subitems: FoliateSearchSubitem[] }
    | { cfi: string; excerpt: FoliateSearchExcerpt };

  export type FoliateAnnotation = {
    value: string;
    color?: string;
    note?: string;
    id?: string;
  };

  export type FoliateRendererElement = HTMLElement & {
    setStyles?: (styles: string) => void;
    getContents: () => Array<{
      index: number;
      doc: Document;
      overlayer?: unknown;
    }>;
    prev: (distance?: number) => Promise<void>;
    next: (distance?: number) => Promise<void>;
    goTo: (target: unknown) => Promise<void>;
    destroy?: () => void;
  };

  export type FoliateBook = {
    metadata?: {
      title?: string | Record<string, string>;
      author?: unknown;
      language?: string | string[];
    };
    dir?: 'ltr' | 'rtl';
    toc?: FoliateTocItem[] | null;
    sections: Array<{
      id: string;
      linear?: string;
      cfi?: string;
      resolveHref?: (href: string) => string;
    }>;
    transformTarget?: EventTarget;
  };

  export type FoliateViewElement = HTMLElement & {
    book: FoliateBook;
    renderer: FoliateRendererElement;
    lastLocation: FoliateLocation | null;
    isFixedLayout: boolean;
    open: (book: File | Blob | string) => Promise<void>;
    close: () => void;
    init: (opts: { lastLocation?: string | { fraction: number } | null; showTextStart?: boolean }) => Promise<void>;
    goTo: (target: string | number | { fraction: number }) => Promise<unknown>;
    goToFraction: (fraction: number) => Promise<void>;
    goLeft: () => Promise<void>;
    goRight: () => Promise<void>;
    prev: (distance?: number) => Promise<void>;
    next: (distance?: number) => Promise<void>;
    deselect: () => void;
    getCFI: (index: number, range?: Range | null) => string;
    addAnnotation: (annotation: FoliateAnnotation, remove?: boolean) => Promise<unknown>;
    deleteAnnotation: (annotation: FoliateAnnotation) => Promise<unknown>;
    search: (opts: {
      query: string;
      index?: number;
      matchCase?: boolean;
      matchDiacritics?: boolean;
      wholeWords?: boolean;
    }) => AsyncGenerator<FoliateSearchResult, void, unknown>;
    clearSearch: () => void;
  };

  export const View: {
    new (): FoliateViewElement;
  };
}

declare module '@/vendor/foliate-js/overlayer.js' {
  export class Overlayer {
    static highlight: (rects: DOMRect[], options?: { color?: string }) => SVGElement;
    static underline: (rects: DOMRect[], options?: { color?: string; width?: number }) => SVGElement;
    static squiggly: (rects: DOMRect[], options?: { color?: string; width?: number }) => SVGElement;
    static outline: (rects: DOMRect[], options?: { color?: string; width?: number }) => SVGElement;
  }
}

declare module '@/vendor/foliate-js/footnotes.js' {
  export class FootnoteHandler extends EventTarget {
    detectFootnotes: boolean;
    handle: (
      book: unknown,
      event: CustomEvent<{ a: HTMLAnchorElement; href: string }>,
    ) => Promise<void> | undefined;
  }
}
