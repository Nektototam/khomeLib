export type CatalogNarrativeSection = {
  heading: string;
  body: string;
};

function normalizeNarrativeText(value: string | null | undefined): string | null {
  const normalized = value?.replace(/\s+/g, ' ').trim() ?? '';
  return normalized || null;
}

function narrativeKey(value: string): string {
  return value.toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

export function buildCatalogNarrativeSections(item: {
  annotation?: string | null;
  description?: string | null;
  summary?: string | null;
}): CatalogNarrativeSection[] {
  const seen = new Set<string>();
  const sections: CatalogNarrativeSection[] = [];

  for (const [heading, raw] of [
    ['Аннотация', item.annotation],
    ['Кратко', item.summary],
    ['Описание', item.description],
  ] as const) {
    const body = normalizeNarrativeText(raw);
    if (!body) {
      continue;
    }

    const key = narrativeKey(body);
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    sections.push({ heading, body });
  }

  return sections;
}
