import { PersonalLibrarySearch } from '@/components/personal/personal-library-search';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { searchPersonalFullText } from '@/lib/server/personalization';
import { requireAuthenticatedUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

type PersonalSearchPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getQuery(searchParams: Record<string, string | string[] | undefined>): string {
  const rawValue = searchParams.q;
  if (typeof rawValue === 'string') {
    return rawValue.trim();
  }
  if (Array.isArray(rawValue) && typeof rawValue[0] === 'string') {
    return rawValue[0].trim();
  }
  return '';
}

export default async function PersonalSearchPage({ searchParams }: PersonalSearchPageProps) {
  await requireAuthenticatedUser('/me/search');

  const resolvedSearchParams = (await searchParams) ?? {};
  const query = getQuery(resolvedSearchParams);

  try {
    const result = query
      ? await searchPersonalFullText({ query, limit: 20, offset: 0 })
      : null;

    return <PersonalLibrarySearch query={query} result={result} />;
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось выполнить полнотекстовый поиск по личной библиотеке.';

    return <ErrorState title="Личный поиск временно недоступен" description={message} />;
  }
}
