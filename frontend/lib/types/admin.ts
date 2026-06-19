export type SourceType = 'nas' | 'local' | 'external' | 'documents';
export type StorageRootScanMode = 'scheduled' | 'manual' | 'watch';
export type StorageRootTrustLevel = 'low' | 'normal' | 'high';
export type ScanJobMode = 'full' | 'incremental';
export type ScanJobRequestedAction = 'pause' | 'cancel';
export type ScanJobStatus = 'queued' | 'running' | 'paused' | 'cancelled' | 'completed' | 'error';
export type ScanJobStatValue = string | number | boolean | null;
export type ScanJobStats = Record<string, ScanJobStatValue>;

export type PaginatedResponse<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

export type AdminUserSummary = {
  id: string;
  username: string;
  is_admin: boolean;
  is_active: boolean;
  last_login_at: string | null;
};

export type AdminUserUpdateInput = {
  is_admin?: boolean;
  is_active?: boolean;
};

export type StorageRootDto = {
  id: string;
  name: string;
  source_type: SourceType;
  root_path: string;
  is_enabled: boolean;
  scan_mode: StorageRootScanMode;
  trust_level: StorageRootTrustLevel;
  priority: number;
  last_scan_at: string | null;
};

export type StorageRootCreateInput = {
  name: string;
  source_type: SourceType;
  root_path: string;
  scan_mode: StorageRootScanMode;
  trust_level: StorageRootTrustLevel;
  priority: number;
  notes?: string;
};

export type StorageRootUpdateInput = {
  name?: string;
  root_path?: string;
  is_enabled?: boolean;
  scan_mode?: StorageRootScanMode;
  trust_level?: StorageRootTrustLevel;
  priority?: number;
  notes?: string;
};

export type StorageRootStatsDto = {
  storage_root_id: string;
  files_count: number;
  books_count: number;
  documents_count: number;
  parse_errors_count: number;
  last_scan_at: string | null;
};

export type ScanJobDto = {
  id: string;
  storage_root_id: string | null;
  job_type: string;
  mode: ScanJobMode;
  status: ScanJobStatus;
  started_at: string;
  finished_at: string | null;
  stats: ScanJobStats;
  requested_action: ScanJobRequestedAction | null;
  requested_action_at: string | null;
};

export type ScanEnqueueResponse = {
  job_id: string;
  status: ScanJobStatus;
};

export type ArchiveTerminalScanJobsInput = {
  statuses?: ScanJobStatus[];
  storageRootId?: string;
};

export type ArchiveTerminalScanJobsResponse = {
  archived_count: number;
};

export type IngestEventDto = {
  id: string;
  content_file_id: string;
  event_type: string;
  status: string;
  payload_json: Record<string, string | number | boolean | null>;
  created_at: string;
};

export type ScanJobsCatalogSummary = {
  scopeLabel: string;
  rootsInScope: number;
  entriesTotal: number;
  booksTotal: number;
  documentsTotal: number;
  latestScanAt: string | null;
};

export type EvalMetricDto = {
  name: string;
  citation_score: number;
  citation_passed: boolean;
  synthesis_score: number | null;
  synthesis_passed: boolean | null;
  expected_citation_pass: boolean;
  expected_synthesis_pass: boolean | null;
};

export type EvalRunResponse = {
  run_at: string;
  total: number;
  citation_passed: number;
  citation_failed: number;
  synthesis_passed: number;
  synthesis_failed: number;
  citation_accuracy: number;
  synthesis_accuracy: number | null;
  metrics: EvalMetricDto[];
};

