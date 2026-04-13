'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import { AdminPagination } from '@/components/admin/admin-pagination';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { IngestEventsTable } from '@/components/admin/ingest-events-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { listIngestEvents } from '@/lib/api/admin';
import { useLiveData } from '@/lib/hooks/use-live-data';
import type { IngestEventDto, PaginatedResponse } from '@/lib/types/admin';

type QueryValue = string | string[] | undefined;

type LiveIngestEventsPageProps = {
  initialResponse: PaginatedResponse<IngestEventDto>;
  status?: string;
  contentFileId?: string;
  limit: number;
  offset: number;
  currentParams: Record<string, QueryValue>;
};

export function LiveIngestEventsPage({
  initialResponse,
  status,
  contentFileId,
  limit,
  offset,
  currentParams,
}: LiveIngestEventsPageProps) {
  const [isLiveEnabled, setIsLiveEnabled] = useState(status === 'error');

  const refreshEvents = useCallback(
    () =>
      listIngestEvents({
        status,
        contentFileId,
        limit,
        offset,
      }),
    [contentFileId, limit, offset, status],
  );

  const {
    data: response,
    errorMessage,
    isRefreshing,
    refresh,
  } = useLiveData({
    initialData: initialResponse,
    fetcher: refreshEvents,
  });

  return (
    <div className="stack admin-page-shell">
      <Card asChild className="stack admin-hero p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack admin-hero-copy">
              <span className="kicker">ingest events</span>
              <h1 className="detail-title">Диагностика ingest-потока</h1>
              <p className="card-summary admin-page-summary">
                Смотрите диагностические события по парсингу и импорту, чтобы быстро находить
                повторяющиеся ошибки и подтверждать, что обработка проходит стабильно.
              </p>
              <div className="meta-list admin-context-list">
                <span>всего events {response.total}</span>
                {status ? <span>фильтр по статусу: {status}</span> : <span>все статусы</span>}
                {contentFileId ? (
                  <span>поиск по content_file_id</span>
                ) : (
                  <span>без фильтра по файлу</span>
                )}
              </div>
            </div>
            <div className="admin-actions-group admin-hero-actions">
              <Button asChild variant="secondary">
                <Link href="/admin/scan-jobs">Scan jobs</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/admin">Dashboard</Link>
              </Button>
            </div>
          </div>
        </section>
      </Card>

      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={12}
        label="Live ingest events"
      />
      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Live refresh ingest events временно недоступен"
          description={`${errorMessage} Пока показываем последнюю успешную историю событий.`}
        />
      ) : null}
      <Card asChild className="stack admin-filter-panel p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">filters</span>
              <h2 className="detail-title">Фильтры ingest events</h2>
              <p className="card-summary admin-section-summary">
                Фильтры помогают быстро выделить ошибки или проверить историю конкретного файла
                после импорта.
              </p>
            </div>
          </div>
          <form className="search-form admin-filter-form" method="get">
            <Select name="status" defaultValue={status ?? ''} className="admin-filter-control">
              <option value="">Все статусы</option>
              <option value="pending">pending</option>
              <option value="completed">completed</option>
              <option value="error">error</option>
            </Select>
            <Input
              type="text"
              name="content_file_id"
              defaultValue={contentFileId ?? ''}
              placeholder="content_file_id"
              className="admin-filter-control"
            />
            <Button type="submit" variant="secondary">
              Применить
            </Button>
          </form>
        </section>
      </Card>

      <IngestEventsTable items={response.items} />
      <AdminPagination
        total={response.total}
        limit={response.limit}
        offset={response.offset}
        pathname="/admin/ingest-events"
        currentParams={currentParams}
        label="Пагинация ingest events"
        itemNounForms={['событие', 'события', 'событий']}
      />
    </div>
  );
}
