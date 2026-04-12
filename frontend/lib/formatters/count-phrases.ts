const numberFormatter = new Intl.NumberFormat('ru-RU');

type NounForms = readonly [one: string, few: string, many: string];

function selectNounForm(count: number, forms: NounForms): string {
  const absCount = Math.abs(count);
  const mod10 = absCount % 10;
  const mod100 = absCount % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return forms[0];
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return forms[1];
  }

  return forms[2];
}

export function formatCountWithNoun(count: number, forms: NounForms): string {
  return `${numberFormatter.format(count)} ${selectNounForm(count, forms)}`;
}

export function formatStorageUnitCount(
  count: number,
  scope?: 'catalog' | 'library' | 'results',
): string {
  const base = formatCountWithNoun(count, [
    'единица хранения',
    'единицы хранения',
    'единиц хранения',
  ]);

  if (scope === 'library') {
    return `${base} в библиотеке`;
  }

  if (scope === 'catalog') {
    return `${base} в каталоге`;
  }

  if (scope === 'results') {
    return `${base} в выдаче`;
  }

  return base;
}

export function getContentTypeNoun(
  contentType: 'book' | 'document',
  options?: { capitalized?: boolean },
): string {
  const noun = contentType === 'book' ? 'книга' : 'документ';

  if (options?.capitalized) {
    return noun.charAt(0).toUpperCase() + noun.slice(1);
  }

  return noun;
}
