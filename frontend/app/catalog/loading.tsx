import { CatalogLoadingShell } from '@/components/catalog/catalog-loading-shell';
import { getDefaultCatalogSearchParams } from '@/lib/formatters/catalog-query';

export default function CatalogLoading() {
  return <CatalogLoadingShell currentParams={getDefaultCatalogSearchParams()} />;
}
