import type { ScanJobDto } from '@/lib/types/admin';
import {
  formatScanMetricValue,
  formatScanProgressTimestamp,
  getScanJobHealthDiagnosis,
  getNumericScanJobStat,
  getOutcomeScanJobMetrics,
  getPrimaryScanJobMetrics,
  getLatestProgressTimestamp,
  getScanJobProgressNarrative,
  getSecondaryScanJobMetrics,
} from '@/lib/formatters/scan-job-progress';

type ScanJobProgressPanelProps = {
  job: ScanJobDto;
};

type ScanJobsProgressOverviewProps = {
  items: ScanJobDto[];
};

function getHealthBadgeClassName(tone: ReturnType<typeof getScanJobHealthDiagnosis>['tone']): string {
  switch (tone) {
    case 'success':
      return 'status-pill success';
    case 'caution':
      return 'status-pill caution';
    case 'warn':
      return 'status-pill warn';
    case 'info':
      return 'status-pill info';
    default:
      return 'status-pill subtle';
  }
}

function ScanJobHealthBadge({ job }: { job: ScanJobDto }) {
  const diagnosis = getScanJobHealthDiagnosis(job);

  return <span className={getHealthBadgeClassName(diagnosis.tone)}>{diagnosis.label}</span>;
}

function sumMetric(items: ScanJobDto[], key: string): number {
  return items.reduce((total, job) => total + getNumericScanJobStat(job.stats, key), 0);
}

export function ScanJobProgressPanel({ job }: ScanJobProgressPanelProps) {
  const narrative = getScanJobProgressNarrative(job);
  const diagnosis = getScanJobHealthDiagnosis(job);
  const primaryMetrics = getPrimaryScanJobMetrics(job.stats);
  const outcomeMetrics = getOutcomeScanJobMetrics(job.stats);
  const secondaryMetrics = getSecondaryScanJobMetrics(job.stats);

  return (
    <section className="panel panel-content stack">
      <div className="stack compact-gap">
        <span className="kicker">progress</span>
        <h2 className="detail-title">Прогресс scan и парсинга</h2>
        <p className="card-summary admin-section-summary">
          <strong>{narrative.title}.</strong> {narrative.description}
        </p>
        <div className="meta-list">
          <span className={getHealthBadgeClassName(diagnosis.tone)}>{diagnosis.label}</span>
          <span className="muted">{diagnosis.detail}</span>
        </div>
      </div>

      <section className="admin-stat-grid">
        {primaryMetrics.map((metric) => (
          <article key={metric.key} className="admin-stat-card">
            <span className="kicker">metric</span>
            <strong className="admin-stat-value">{formatScanMetricValue(metric.value)}</strong>
            <p className="card-summary">{metric.label}</p>
          </article>
        ))}
      </section>

      <section className="stack compact-gap">
        <div className="stack compact-gap">
          <span className="kicker">incremental breakdown</span>
          <h3 className="card-title">Что произошло в этом проходе</h3>
          <p className="card-summary admin-section-summary">
            Отдельный breakdown по new / updated / skipped / missing / restored помогает
            читать incremental scan без гадания по raw stats.
          </p>
        </div>
        <section className="admin-stat-grid">
          {outcomeMetrics.map((metric) => (
            <article key={metric.key} className="admin-stat-card">
              <span className="kicker">outcome</span>
              <strong className="admin-stat-value">{formatScanMetricValue(metric.value)}</strong>
              <p className="card-summary">{metric.label}</p>
            </article>
          ))}
        </section>
      </section>

      {secondaryMetrics.length > 0 ? (
        <div className="definition-list two-columns-grid">
          {secondaryMetrics.map((metric) => (
            <div key={metric.key} className="definition-row">
              <dt>{metric.label}</dt>
              <dd>
                {metric.key === 'lastProgressAtTs'
                  ? formatScanProgressTimestamp(metric.value)
                  : formatScanMetricValue(metric.value)}
              </dd>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function ScanJobsProgressOverview({ items }: ScanJobsProgressOverviewProps) {
  const runningItems = items.filter((job) => job.status === 'running');
  const runningJobs = items.filter((job) => job.status === 'running').length;
  const queuedJobs = items.filter((job) => job.status === 'queued').length;
  const pausedJobs = items.filter((job) => job.status === 'paused').length;
  const activeJobs = runningJobs + queuedJobs + pausedJobs;
  const runningDiagnoses = runningItems.map((job) => getScanJobHealthDiagnosis(job));
  const healthyRunning = runningDiagnoses.filter((job) => job.tone === 'success').length;
  const slowRunning = runningDiagnoses.filter((job) => job.tone === 'caution').length;
  const stalledRunning = runningDiagnoses.filter((job) => job.tone === 'warn').length;
  const pendingRunning = runningDiagnoses.filter((job) => job.tone === 'info').length;

  const totalFiles = sumMetric(items, 'filesDiscovered');
  const totalTexts = sumMetric(items, 'textsExtracted');
  const totalChunks = sumMetric(items, 'chunksCreated');
  const totalEvents = sumMetric(items, 'ingestEventsCreated');
  const outcomeMetrics = getOutcomeScanJobMetrics({
    contentFilesCreated: sumMetric(items, 'contentFilesCreated'),
    contentFilesUpdated: sumMetric(items, 'contentFilesUpdated'),
    contentFilesSkipped: sumMetric(items, 'contentFilesSkipped'),
    contentFilesMarkedMissing: sumMetric(items, 'contentFilesMarkedMissing'),
    contentItemsMarkedDeleted: sumMetric(items, 'contentItemsMarkedDeleted'),
    contentItemsRestored: sumMetric(items, 'contentItemsRestored'),
  });
  const lastProgressTs = getLatestProgressTimestamp(items);

  const overviewDiagnosis = (() => {
    if (stalledRunning > 0) {
      return {
        tone: 'warn' as const,
        value: stalledRunning,
        label: 'похоже зависло',
        description: `У ${stalledRunning} running job последний checkpoint старше минуты.`,
      };
    }
    if (slowRunning > 0) {
      return {
        tone: 'caution' as const,
        value: slowRunning,
        label: 'есть замедление',
        description: `У ${slowRunning} running job checkpoint не обновлялся уже больше 15 секунд.`,
      };
    }
    if (healthyRunning > 0) {
      return {
        tone: 'success' as const,
        value: healthyRunning,
        label: 'worker активен',
        description: `У ${healthyRunning} running job недавно был свежий checkpoint.`,
      };
    }
    if (pendingRunning > 0) {
      return {
        tone: 'info' as const,
        value: pendingRunning,
        label: 'ждём первый checkpoint',
        description: `У ${pendingRunning} running job worker уже стартовал, но heartbeat ещё не записан.`,
      };
    }
    if (queuedJobs > 0) {
      return {
        tone: 'info' as const,
        value: queuedJobs,
        label: 'очередь ждёт worker',
        description: `Сейчас ${queuedJobs} job ожидают старта.`,
      };
    }

    return {
      tone: 'subtle' as const,
      value: 0,
      label: 'активной работы нет',
      description: 'В текущей выборке нет running job, которые должны накапливать прогресс прямо сейчас.',
    };
  })();

  return (
    <div className="stack">
      <section className="admin-stat-grid admin-summary-grid">
        <article className="admin-stat-card">
          <span className="kicker">worker health</span>
          <strong className="admin-stat-value">{formatScanMetricValue(overviewDiagnosis.value)}</strong>
          <div className="meta-list">
            <span className={getHealthBadgeClassName(overviewDiagnosis.tone)}>{overviewDiagnosis.label}</span>
          </div>
          <p className="card-summary">
            {overviewDiagnosis.description}
          </p>
          {lastProgressTs ? (
            <p className="muted">Последний checkpoint: {formatScanProgressTimestamp(lastProgressTs)}</p>
          ) : null}
        </article>
        <article className="admin-stat-card">
          <span className="kicker">activity</span>
          <strong className="admin-stat-value">{formatScanMetricValue(activeJobs)}</strong>
          <p className="card-summary">
            {activeJobs > 0
              ? `Активные job на экране: running ${runningJobs}, queued ${queuedJobs}, paused ${pausedJobs}.`
              : 'Сейчас активных job в текущей выборке нет.'}
          </p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">scan</span>
          <strong className="admin-stat-value">{formatScanMetricValue(totalFiles)}</strong>
          <p className="card-summary">Файлов обработано в видимой выборке job.</p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">text</span>
          <strong className="admin-stat-value">{formatScanMetricValue(totalTexts)}</strong>
          <p className="card-summary">Текстов извлечено; для running job счётчик обновляется live.</p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">text prep</span>
          <strong className="admin-stat-value">{formatScanMetricValue(totalChunks)}</strong>
          <p className="card-summary">
            Подготовленных текстовых единиц для дальнейшей semantic-обработки: {formatScanMetricValue(totalChunks)}. Events: {formatScanMetricValue(totalEvents)}.
          </p>
        </article>
      </section>

      <section className="stack compact-gap">
        <div className="stack compact-gap">
          <span className="kicker">incremental breakdown</span>
          <h3 className="card-title">Итог incremental-прохода</h3>
          <p className="card-summary admin-section-summary">
            Отдельно показываем new / updated / skipped / missing / restored по видимой
            выборке job, чтобы оператор сразу видел характер изменений, а не только общий объём.
          </p>
        </div>
        <section className="admin-stat-grid">
          {outcomeMetrics.map((metric) => (
            <article key={metric.key} className="admin-stat-card">
              <span className="kicker">outcome</span>
              <strong className="admin-stat-value">{formatScanMetricValue(metric.value)}</strong>
              <p className="card-summary">{metric.label}</p>
            </article>
          ))}
        </section>
      </section>
    </div>
  );
}
