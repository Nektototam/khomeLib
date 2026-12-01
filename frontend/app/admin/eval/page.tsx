import { ConversationalEvalPanel } from '@/components/admin/conversational-eval-panel';
import { requireAdminUser } from '@/lib/server/session';

export default async function AdminEvalPage() {
  await requireAdminUser('/admin/eval');
  return <ConversationalEvalPanel />;
}
