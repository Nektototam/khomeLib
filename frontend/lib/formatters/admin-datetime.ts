export function formatAdminDateTime(
  value: string | null | undefined,
  emptyLabel = '—',
): string {
  if (!value) {
    return emptyLabel;
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
