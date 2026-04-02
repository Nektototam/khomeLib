export type SourceType = 'nas' | 'local' | 'external' | 'documents';
export type StorageRootScanMode = 'scheduled' | 'manual' | 'watch';
export type StorageRootTrustLevel = 'low' | 'normal' | 'high';
export type ScanJobMode = 'full' | 'incremental';
export type ScanJobStatus = 'queued' | 'running' | 'completed' | 'error';

export type PaginatedResponse<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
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
  stats: Record<string, number>;
};

export type ScanEnqueueResponse = {
  job_id: string;
  status: ScanJobStatus;
};

export type IngestEventDto = {
  id: string;
  content_file_id: string;
  event_type: string;
  status: string;
  payload_json: Record<string, string | number | boolean | null>;
  created_at: string;
};
