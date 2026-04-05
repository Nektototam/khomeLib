import type { ScanJobDto, ScanJobStats } from '@/lib/types/admin';

export type ScanJobSnapshot = Pick<ScanJobDto, 'status' | 'requested_action' | 'stats'>;
export type ScanJobHealthTone = 'success' | 'caution' | 'warn' | 'info' | 'subtle';

export type ScanJobProgressMetric = {
  key: string;
  label: string;
  shortLabel: string;
  value: number;
};

export type ScanJobHealthDiagnosis = {
  tone: ScanJobHealthTone;
  label: string;
  detail: string;
  ageSeconds: number | null;
};

const numberFormatter = new Intl.NumberFormat('ru-RU');

const PRIMARY_METRICS = [
  { key: 'filesDiscovered', label: 'Файлов обработано', shortLabel: 'файлы' },
  { key: 'contentItemsCreated', label: 'Карточек создано', shortLabel: 'карточки' },
  { key: 'textsExtracted', label: 'Текстов извлечено', shortLabel: 'тексты' },
  { key: 'chunksCreated', label: 'Текстовых единиц подготовлено', shortLabel: 'подготовка' },
] as const;

const OUTCOME_METRICS = [
  {
    key: 'contentFilesCreated',
    label: 'Новых файловых записей',
    shortLabel: 'new',
  },
  {
    key: 'contentFilesUpdated',
    label: 'Файловых записей обновлено',
    shortLabel: 'updated',
  },
  {
    key: 'contentFilesSkipped',
    label: 'Пропущено без изменений',
    shortLabel: 'skipped',
  },
  {
    key: 'contentFilesMarkedMissing',
    label: 'Файлов помечено missing',
    shortLabel: 'missing',
  },
  {
    key: 'contentItemsMarkedDeleted',
    label: 'Карточек скрыто из корпуса',
    shortLabel: 'hidden',
  },
  {
    key: 'contentItemsRestored',
    label: 'Карточек восстановлено',
    shortLabel: 'restored',
  },
] as const;

const SECONDARY_METRICS = [
  { key: 'lastProgressAtTs', label: 'Последний checkpoint', shortLabel: 'checkpoint' },
  { key: 'requestedStorageRoots', label: 'Источников в запросе', shortLabel: 'источники' },
  { key: 'rootsScanned', label: 'Источников затронуто', shortLabel: 'roots' },
  { key: 'metadataExtracted', label: 'Метаданных извлечено', shortLabel: 'metadata' },
  { key: 'ingestEventsCreated', label: 'Ingest events создано', shortLabel: 'events' },
  { key: 'missingRoots', label: 'Недоступных источников', shortLabel: 'missing roots' },
  { key: 'pauseCount', label: 'Пауза подтверждена', shortLabel: 'pauses' },
  { key: 'resumeCount', label: 'Возобновлений', shortLabel: 'resumes' },
  { key: 'cancelAcknowledged', label: 'Отмена подтверждена', shortLabel: 'cancels' },
] as const;

const FAILURE_REASON_LABELS: Record<string, string> = {
  workerException: 'сбой внутри worker',
  queueUnavailable: 'очередь Redis недоступна',
  queueOrphaned: 'job пропала из очереди',
  duplicateSuppressed: 'дубликат подавлен',
  staleBeforeFirstCheckpoint: 'worker не записал первый checkpoint',
  staleHeartbeatExpired: 'worker перестал обновлять checkpoint',
};

export function getNumericScanJobStat(stats: ScanJobStats, key: string): number {
  const value = stats[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}


export function getTextScanJobStat(stats: ScanJobStats, key: string): string | null {
  const value = stats[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}


export function getScanJobFailureDetails(stats: ScanJobStats): {
  reason: string | null;
  reasonLabel: string | null;
  stage: string | null;
  message: string | null;
  lastCompletedRelativePath: string | null;
  lastCompletedArchiveMemberPath: string | null;
} {
  const reason = getTextScanJobStat(stats, 'errorReason');
  return {
    reason,
    reasonLabel: reason ? (FAILURE_REASON_LABELS[reason] ?? reason) : null,
    stage: getTextScanJobStat(stats, 'errorStage'),
    message: getTextScanJobStat(stats, 'errorMessage'),
    lastCompletedRelativePath: getTextScanJobStat(stats, 'lastCompletedRelativePath'),
    lastCompletedArchiveMemberPath: getTextScanJobStat(stats, 'lastCompletedArchiveMemberPath'),
  };
}


function formatFailureCheckpoint(stats: ScanJobStats): string | null {
  const failure = getScanJobFailureDetails(stats);
  return failure.lastCompletedRelativePath ?? failure.lastCompletedArchiveMemberPath;
}


function formatFailureSummary(stats: ScanJobStats): string | null {
  const failure = getScanJobFailureDetails(stats);
  const parts: string[] = [];
  if (failure.reasonLabel) {
    parts.push(failure.reasonLabel);
  }
  const checkpoint = formatFailureCheckpoint(stats);
  if (checkpoint) {
    parts.push(`последний файл ${checkpoint}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}


function formatFailureDescription(stats: ScanJobStats): string {
  const failure = getScanJobFailureDetails(stats);
  const parts: string[] = [];
  if (failure.reasonLabel) {
    parts.push(`Причина: ${failure.reasonLabel}.`);
  }
  if (failure.stage) {
    parts.push(`Стадия: ${failure.stage}.`);
  }
  if (failure.message) {
    parts.push(`Сообщение: ${failure.message}.`);
  }
  const checkpoint = formatFailureCheckpoint(stats);
  if (checkpoint) {
    parts.push(`Последний checkpoint backend указывал на ${checkpoint}.`);
  }
  return parts.join(' ');
}

function toMetric(
  stats: ScanJobStats,
  config: { key: string; label: string; shortLabel: string },
): ScanJobProgressMetric {
  return {
    ...config,
    value: getNumericScanJobStat(stats, config.key),
  };
}

function hasMeaningfulProgress(stats: ScanJobStats): boolean {
  return getPrimaryScanJobMetrics(stats).some((metric) => metric.value > 0)
    || getOutcomeScanJobMetrics(stats).some((metric) => metric.value > 0)
    || getNumericScanJobStat(stats, 'ingestEventsCreated') > 0;
}

function formatBaseProgressSentence(stats: ScanJobStats): string {
  const files = formatScanMetricValue(getNumericScanJobStat(stats, 'filesDiscovered'));
  const items = formatScanMetricValue(getNumericScanJobStat(stats, 'contentItemsCreated'));
  const texts = formatScanMetricValue(getNumericScanJobStat(stats, 'textsExtracted'));
  const chunks = formatScanMetricValue(getNumericScanJobStat(stats, 'chunksCreated'));

  return `Уже обработано ${files} файлов, создано ${items} карточек, извлечено ${texts} текстов и подготовлено ${chunks} текстовых единиц.`;
}

function formatOutcomeSentence(stats: ScanJobStats): string {
  const visibleOutcomeMetrics = getOutcomeScanJobMetrics(stats).filter(
    (metric) => metric.value > 0,
  );
  if (visibleOutcomeMetrics.length === 0) {
    return '';
  }

  const summary = visibleOutcomeMetrics
    .map((metric) => `${metric.shortLabel} ${formatScanMetricValue(metric.value)}`)
    .join(', ');
  return ` По итогам прохода: ${summary}.`;
}

function formatProgressSentence(stats: ScanJobStats): string {
  const sentences: string[] = [];

  if (getPrimaryScanJobMetrics(stats).some((metric) => metric.value > 0)) {
    sentences.push(formatBaseProgressSentence(stats));
  }

  const outcomeSentence = formatOutcomeSentence(stats);
  if (outcomeSentence) {
    sentences.push(outcomeSentence.trim());
  }

  return sentences.join(' ');
}

function formatRootsHint(stats: ScanJobStats): string {
  const requestedRoots = getNumericScanJobStat(stats, 'requestedStorageRoots');
  if (requestedRoots <= 0) {
    return '';
  }

  const touchedRoots = Math.min(getNumericScanJobStat(stats, 'rootsScanned'), requestedRoots);
  return ` В текущем проходе затронуто ${formatScanMetricValue(touchedRoots)} из ${formatScanMetricValue(requestedRoots)} источников.`;
}

export function formatScanMetricValue(value: number): string {
  return numberFormatter.format(value);
}

export function formatScanProgressTimestamp(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '—';
  }

  return new Date(value * 1000).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
}

export function formatRelativeProgressAge(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }

  if (seconds < 60) {
    return `${Math.max(0, Math.floor(seconds))} сек назад`;
  }

  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} мин назад`;
  }

  return `${Math.floor(seconds / 3600)} ч назад`;
}

export function getScanJobHealthDiagnosis(
  job: ScanJobSnapshot,
  nowMs: number = Date.now(),
): ScanJobHealthDiagnosis {
  const lastProgressAtTs = getNumericScanJobStat(job.stats, 'lastProgressAtTs');

  if (job.status === 'queued') {
    return {
      tone: 'info',
      label: 'ждёт старта',
      detail: 'Job стоит в очереди и ждёт свободный worker.',
      ageSeconds: null,
    };
  }

  if (job.status === 'paused') {
    return {
      tone: 'info',
      label: 'на паузе',
      detail: 'Прогресс остановлен сознательно и продолжится только после resume.',
      ageSeconds: null,
    };
  }

  if (job.status === 'error') {
    const failure = getScanJobFailureDetails(job.stats);
    return {
      tone: 'warn',
      label: failure.reasonLabel ?? 'ошибка',
      detail:
        failure.message
        ?? 'Job завершился с ошибкой; проверьте backend/worker logs и detail view job.',
      ageSeconds: null,
    };
  }

  if (job.status !== 'running') {
    return {
      tone: 'subtle',
      label: 'не активно',
      detail: 'Сейчас эта job не должна накапливать новый прогресс.',
      ageSeconds: null,
    };
  }

  if (lastProgressAtTs <= 0) {
    return {
      tone: 'info',
      label: 'ждём первый checkpoint',
      detail: 'Worker уже взял job, но первый checkpoint backend ещё не записан.',
      ageSeconds: null,
    };
  }

  const ageSeconds = Math.max(0, Math.floor(nowMs / 1000 - lastProgressAtTs));
  const ageText = formatRelativeProgressAge(ageSeconds);

  if (ageSeconds <= 15) {
    return {
      tone: 'success',
      label: 'worker активен',
      detail: `Последний checkpoint был ${ageText}.`,
      ageSeconds,
    };
  }

  if (ageSeconds <= 60) {
    return {
      tone: 'caution',
      label: 'прогресс замедлился',
      detail: `Новый checkpoint не появлялся уже ${ageText}.`,
      ageSeconds,
    };
  }

  return {
    tone: 'warn',
    label: 'давно нет прогресса',
    detail: `Последний checkpoint был ${ageText}; стоит проверить worker и логи.`,
    ageSeconds,
  };
}

export function getLatestProgressTimestamp(items: ScanJobSnapshot[]): number | null {
  const values = items
    .map((job) => getNumericScanJobStat(job.stats, 'lastProgressAtTs'))
    .filter((value) => value > 0);

  if (values.length === 0) {
    return null;
  }

  return Math.max(...values);
}

export function getPrimaryScanJobMetrics(stats: ScanJobStats): ScanJobProgressMetric[] {
  return PRIMARY_METRICS.map((metric) => toMetric(stats, metric));
}

export function getOutcomeScanJobMetrics(stats: ScanJobStats): ScanJobProgressMetric[] {
  return OUTCOME_METRICS.map((metric) => toMetric(stats, metric));
}

export function getSecondaryScanJobMetrics(stats: ScanJobStats): ScanJobProgressMetric[] {
  return SECONDARY_METRICS.map((metric) => toMetric(stats, metric)).filter((metric) => metric.value > 0);
}

export function summarizeScanJobStats(job: ScanJobSnapshot): string {
  const visibleMetrics = getPrimaryScanJobMetrics(job.stats).filter((metric) => metric.value > 0);
  const visibleOutcomeMetrics = getOutcomeScanJobMetrics(job.stats).filter(
    (metric) => metric.value > 0,
  );
  const lastProgressAtTs = getNumericScanJobStat(job.stats, 'lastProgressAtTs');
  const health = getScanJobHealthDiagnosis(job);
  const failureSummary = formatFailureSummary(job.stats);

  if (visibleMetrics.length > 0 || visibleOutcomeMetrics.length > 0) {
    const compactOutcomeMetrics = visibleOutcomeMetrics.slice(
      0,
      visibleMetrics.length > 0 ? 2 : 3,
    );
    const summary = [...visibleMetrics, ...compactOutcomeMetrics]
      .map((metric) => `${metric.shortLabel} ${formatScanMetricValue(metric.value)}`)
      .join(' · ');
    const heartbeat = lastProgressAtTs > 0 ? ` · checkpoint ${new Date(lastProgressAtTs * 1000).toLocaleTimeString('ru-RU')}` : '';
    const prefix = job.status === 'running' ? `${health.label} · ` : '';
    const errorPrefix = job.status === 'error' && failureSummary ? `ошибка · ${failureSummary} · ` : '';
    return job.requested_action
      ? `${errorPrefix || prefix}${summary}${heartbeat} · ожидает ${job.requested_action}`
      : `${errorPrefix || prefix}${summary}${heartbeat}`;
  }

  if (job.requested_action) {
    return `ожидает подтверждения worker: ${job.requested_action}`;
  }

  switch (job.status) {
    case 'queued':
      return health.label;
    case 'running':
      return `${health.label} · ${health.detail}`;
    case 'paused':
      return health.label;
    case 'cancelled':
      return 'остановлен оператором';
    case 'completed':
      return 'обработка завершена';
    case 'error':
      return failureSummary ? `ошибка · ${failureSummary}` : 'завершился с ошибкой';
    default:
      return 'статистика пока пуста';
  }
}

export function getScanJobProgressNarrative(job: ScanJobSnapshot): {
  title: string;
  description: string;
} {
  const health = getScanJobHealthDiagnosis(job);
  const progressKnown = hasMeaningfulProgress(job.stats);
  const progressSentence = progressKnown
    ? formatProgressSentence(job.stats)
    : 'Первые счётчики появятся после того, как worker завершит первый безопасный шаг.';
  const rootsHint = formatRootsHint(job.stats);
  const lastProgressAtTs = getNumericScanJobStat(job.stats, 'lastProgressAtTs');
  const heartbeatHint = lastProgressAtTs > 0
    ? ` Последний checkpoint backend: ${formatScanProgressTimestamp(lastProgressAtTs)}.`
    : '';
  const failureDescription = formatFailureDescription(job.stats);

  if (job.requested_action === 'pause') {
    return {
      title: 'Остановка на безопасной точке',
      description: `Worker завершает текущий шаг перед постановкой на паузу. ${progressSentence}${rootsHint}${heartbeatHint}`,
    };
  }

  if (job.requested_action === 'cancel') {
    return {
      title: 'Остановка по команде оператора',
      description: `Worker завершает текущий шаг перед отменой job. ${progressSentence}${rootsHint}${heartbeatHint}`,
    };
  }

  switch (job.status) {
    case 'queued':
      return {
        title: 'Ожидает запуска',
        description:
          'Job уже в очереди и ждёт свободный worker. После старта здесь начнут расти счётчики scan, text extraction и chunking.',
      };
    case 'running':
      return {
        title: 'Идёт scan и парсинг',
        description: `${progressSentence}${rootsHint}${heartbeatHint} Диагностика: ${health.detail}`,
      };
    case 'paused':
      return {
        title: 'Пауза подтверждена',
        description: `Job остановлен на checkpoint и готов к resume без создания новой записи истории. ${progressSentence}${rootsHint}${heartbeatHint}`,
      };
    case 'cancelled':
      return {
        title: 'Job остановлен',
        description: `Отмена подтверждена, новый прогресс больше не накапливается. ${progressSentence}${rootsHint}${heartbeatHint}`,
      };
    case 'completed':
      return {
        title: 'Сканирование завершено',
        description: `${progressSentence}${rootsHint}${heartbeatHint}`,
      };
    case 'error':
      return {
        title: 'Нужна проверка оператора',
        description: `${failureDescription || 'Job завершился с ошибкой.'} Последний сохранённый прогресс: ${progressSentence.toLowerCase()}${rootsHint}${heartbeatHint}`,
      };
    default:
      return {
        title: 'Прогресс недоступен',
        description: 'Статистика пока не накоплена.',
      };
  }
}
