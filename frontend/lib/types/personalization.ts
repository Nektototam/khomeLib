import type { UserSummary } from '@/lib/types/auth';

export type ReaderState = {
  content_item_id: string;
  content_item_title: string | null;
  progress_percent: number;
  current_locator: Record<string, unknown>;
  first_opened_at: string | null;
  last_opened_at: string | null;
  completed_at: string | null;
  open_count: number;
  view_preferences: Record<string, unknown>;
};

export type PersonalContext = {
  user: UserSummary;
  continue_reading: ReaderState[];
  recently_opened: ReaderState[];
  admin_capabilities?: {
    can_access_admin: boolean;
  } | null;
};

export type SaveReaderStateInput = {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences?: Record<string, unknown>;
};
