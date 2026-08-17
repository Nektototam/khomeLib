import type { ScanJobDto } from '@/lib/types/admin';
import { Card } from '@/components/ui/card';
import {
  formatDuration,
  formatScanJobRate,
  formatScanMetricValue,
  formatScanProgressTimestamp,
  getScanJobHealthDiagnosis,
  getOutcomeScanJobMetrics,
  getPrimaryScanJobMetrics,
  getScanJobPace,
  getSecondaryScanJobMetrics,
  getScanJobProgressNarrative,
} from '@/lib/formatters/scan-job-progress';

type ScanJobProgressPanelProps = {
  job: ScanJobDto;
  siblingJobs?: ScanJobDto[];
};

type ScanJobPaceStripProps = {
  job: ScanJobDto;
  siblingJobs?: ScanJobDto[];
};

function getHealthBadgeClassName(
  tone: ReturnType<typeof getScanJobHealthDiagnosis>['tone'],
): string {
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

function getEtaCopy(job: ScanJobDto, siblingJobs: ScanJobDto[] = []) {
  const pace = getScanJobPace(job, { siblingJobs });

  if (pace.expectedTotal === null) {
    return {
      value: 'пока нет',
      summary: 'объём первого полного прохода ещё неизвестен',
    };
  }

  if (job.status === 'running' && pace.remainingFiles === 0) {
    return {
      value: '—',
      summary: 'уже больше прошлого прохода; ETA нет',
    };
  }

  if (pace.etaSeconds !== null) {
    return {
      value: formatDuration(pace.etaSeconds),
      summary: `ещё ${formatScanMetricValue(pace.remainingFiles ?? 0)} из ${formatScanMetricValue(pace.expectedTotal)}`,
    };
  }

  return {
    value: '—',
    summary: 'темп ещё считается',
  };
}

export function ScanJobPaceStrip({ job, siblingJobs = [] }: ScanJobPaceStripProps) {
  const pace = getScanJobPace(job, { siblingJobs });
  const eta = getEtaCopy(job, siblingJobs);

  return (
    <section className="scan-live-metrics" aria-label="Темп сканирования">
      <article className="admin-stat-card">
        <span className="kicker">elapsed</span>
        <strong className="admin-stat-value">{formatDuration(pace.elapsedSeconds)}</strong>
        <p className="card-summary">с начала задания</p>
      </article>
      <article className="admin-stat-card">
        <span className="kicker">files</span>
        <strong className="admin-stat-value">{formatScanMetricValue(pace.filesProcessed)}</strong>
        <p className="card-summary">обработано в этом проходе</p>
      </article>
      <article className="admin-stat-card">
        <span className="kicker">rate</span>
        <strong className="admin-stat-value">{formatScanJobRate(pace.filesPerMinute)}</strong>
        <p className="card-summary">
          {pace.filesPerMinute === null
            ? 'появится после первых десятков секунд'
            : 'файлов в минуту'}
        </p>
      </article>
      <article className="admin-stat-card">
        <span className="kicker">eta</span>
        <strong className="admin-stat-value">{eta.value}</strong>
        <p className="card-summary">{eta.summary}</p>
      </article>
    </section>
  );
}

export function ScanJobProgressPanel({ job, siblingJobs = [] }: ScanJobProgressPanelProps) {
  const narrative = getScanJobProgressNarrative(job);
  const diagnosis = getScanJobHealthDiagnosis(job);
  const primaryMetrics = getPrimaryScanJobMetrics(job.stats);
  const outcomeMetrics = getOutcomeScanJobMetrics(job.stats);
  const secondaryMetrics = getSecondaryScanJobMetrics(job.stats);
  const pace = getScanJobPace(job, { siblingJobs });

  return (
    <Card asChild className="stack p-6">
      <section>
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

        <ScanJobPaceStrip job={job} siblingJobs={siblingJobs} />

        {pace.currentPath ? (
          <p className="scan-live-path-row">
            <span className="kicker">now</span>
            <span className="scan-live-path">{pace.currentPath}</span>
          </p>
        ) : null}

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
              Отдельный breakdown по new / updated / skipped / missing / restored помогает читать
              incremental scan без гадания по raw stats.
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
    </Card>
  );
}
