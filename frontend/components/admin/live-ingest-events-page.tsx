'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import { AdminPageHero, AdminPageShell, AdminSectionCard } from '@/components/admin/admin-shell';
import { AdminPagination } from '@/components/admin/admin-pagination';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { IngestEventsTable } from '@/components/admin/ingest-events-table';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel, FormActions } from '@/components/ui/form-layout';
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
    <AdminPageShell>
      <AdminPageHero
        kicker="ingest events"
        title="Диагностика ingest-потока"
        summary="Смотрите диагностические события по парсингу и импорту, чтобы быстро находить повторяющиеся ошибки и подтверждать, что обработка проходит стабильно."
        meta={
          <>
            <span>всего events {response.total}</span>
            {status ? <span>фильтр по статусу: {status}</span> : <span>все статусы</span>}
            {contentFileId ? <span>поиск по content_file_id</span> : <span>без фильтра по файлу</span>}
          </>
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/admin/scan-jobs">Задания</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/admin">Панель</Link>
            </Button>
          </>
        }
      />

      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={12}
        label="Автообновление"
      />
      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Автообновление журнала временно недоступно"
          description={`${errorMessage} Пока показываем последнюю успешную историю событий.`}
        />
      ) : null}
      <AdminSectionCard
        cardClassName="admin-filter-panel"
        kicker="filters"
        title="Фильтры ingest events"
        summary="Фильтры помогают быстро выделить ошибки или проверить историю конкретного файла после импорта."
      >
          <form className="search-form admin-filter-form" method="get">
            <Field>
              <FieldLabel>Статус</FieldLabel>
              <Select name="status" defaultValue={status ?? ''} className="admin-filter-control">
                <option value="">Все статусы</option>
                <option value="pending">pending</option>
                <option value="completed">completed</option>
                <option value="error">error</option>
              </Select>
            </Field>
            <Field>
              <FieldLabel>content_file_id</FieldLabel>
              <Input
                type="text"
                name="content_file_id"
                defaultValue={contentFileId ?? ''}
                placeholder="content_file_id"
                className="admin-filter-control"
              />
            </Field>
            <FormActions>
              <Button type="submit" variant="secondary">
                Применить
              </Button>
            </FormActions>
          </form>
      </AdminSectionCard>

      <IngestEventsTable items={response.items} />
      <AdminPagination
        total={response.total}
        limit={response.limit}
        offset={response.offset}
        pathname="/admin/ingest-events"
        currentParams={currentParams}
        label="Пагинация журнала"
        itemNounForms={['событие', 'события', 'событий']}
      />
    </AdminPageShell>
  );
}
