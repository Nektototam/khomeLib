'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ScanJobDetail } from '@/components/admin/scan-job-detail';
import { getScanJob } from '@/lib/api/admin';
import { useLiveData } from '@/lib/hooks/use-live-data';
import type { ScanJobDto, StorageRootDto } from '@/lib/types/admin';

type LiveScanJobDetailProps = {
  initialJob: ScanJobDto;
  storageRoots: StorageRootDto[];
  queued?: string;
  resumed?: string;
  pauseRequested?: string;
  cancelRequested?: string;
  error?: string;
};

function isRefreshingJob(status: ScanJobDto['status']): boolean {
  return status === 'queued' || status === 'running';
}

function isServerOwnedJob(status: ScanJobDto['status']): boolean {
  return status === 'queued' || status === 'running' || status === 'paused';
}

export function LiveScanJobDetail({
  initialJob,
  storageRoots,
  queued,
  resumed,
  pauseRequested,
  cancelRequested,
  error,
}: LiveScanJobDetailProps) {
  const [isLiveEnabled, setIsLiveEnabled] = useState(isRefreshingJob(initialJob.status));

  const refreshJob = useCallback(() => getScanJob(initialJob.id), [initialJob.id]);
  const {
    data: job,
    errorMessage,
    isRefreshing,
    refresh,
  } = useLiveData({
    initialData: initialJob,
    fetcher: refreshJob,
  });

  useEffect(() => {
    if (!isRefreshingJob(job.status)) {
      setIsLiveEnabled(false);
    }
  }, [job.status]);

  const storageRoot = useMemo(
    () => storageRoots.find((item) => item.id === job.storage_root_id) ?? null,
    [job.storage_root_id, storageRoots],
  );

  return (
    <div className="stack admin-page-shell">
      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={6}
        label="Автообновление"
      />
      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Live refresh job временно недоступен"
          description={`${errorMessage} На экране остаётся последняя успешно загруженная версия job.`}
        />
      ) : null}
      {queued ? (
        <NoticeBanner
          tone="success"
          title="Scan job поставлен в очередь"
          description="Worker подхватит задачу и обновит статистику после начала обработки."
        />
      ) : null}
      {resumed ? (
        <NoticeBanner
          tone="success"
          title="Scan job снова в очереди"
          description="Worker продолжит обработку с сохранённой контрольной точки, как только освободится слот."
        />
      ) : null}
      {pauseRequested ? (
        <NoticeBanner
          tone="success"
          title="Запрос на паузу отправлен"
          description="Worker завершит текущий безопасный шаг и переведёт job в paused с checkpoint для resume."
        />
      ) : null}
      {cancelRequested ? (
        <NoticeBanner
          tone="success"
          title="Запрос на отмену отправлен"
          description="Если job уже выполняется, worker остановит её на ближайшей безопасной контрольной точке."
        />
      ) : null}
      {error ? (
        <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
      ) : null}
      {isServerOwnedJob(job.status) ? (
        <NoticeBanner
          tone="info"
          title="Вкладку можно закрыть"
          description="Задание живёт на сервере, а не в браузере. Эта страница только показывает прогресс; закрытие вкладки его не остановит."
        />
      ) : null}
      {job.requested_action ? (
        <NoticeBanner
          tone="info"
          title="Ожидается lifecycle-действие"
          description={`Для job уже запрошено действие ${job.requested_action}; повторная команда станет доступна после подтверждения worker.`}
        />
      ) : null}
      <ScanJobDetail job={job} storageRoot={storageRoot} />
    </div>
  );
}
