import type { StorageRootCreateInput } from '@/lib/types/admin';

type StorageRootFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  errorMessage?: string | null;
  defaults?: Partial<StorageRootCreateInput>;
};

export function StorageRootForm({
  action,
  errorMessage,
  defaults,
}: StorageRootFormProps) {
  return (
    <form action={action} className="panel panel-content stack admin-form">
      <span className="kicker">new storage root</span>
      <h2 className="detail-title">Подключить новый источник</h2>
      {errorMessage ? (
        <p className="muted admin-form-error">{errorMessage}</p>
      ) : (
        <p className="muted">
          Добавьте NAS share, локальную папку или отдельный каталог документов для следующего scan.
        </p>
      )}

      <div className="form-grid two-columns">
        <label className="form-field">
          <span>Название</span>
          <input
            className="search-input"
            type="text"
            name="name"
            defaultValue={defaults?.name ?? ''}
            placeholder="Main NAS Library"
            required
          />
        </label>

        <label className="form-field">
          <span>Тип источника</span>
          <select
            className="search-input"
            name="source_type"
            defaultValue={defaults?.source_type ?? 'nas'}
          >
            <option value="nas">NAS</option>
            <option value="local">Local</option>
            <option value="external">External</option>
            <option value="documents">Documents</option>
          </select>
        </label>

        <label className="form-field full-width">
          <span>Путь</span>
          <input
            className="search-input"
            type="text"
            name="root_path"
            defaultValue={defaults?.root_path ?? ''}
            placeholder="Z:\\fb2.Flibusta.Net\\ or D:\\Docs\\Research"
            required
          />
        </label>

        <label className="form-field">
          <span>Режим scan</span>
          <select
            className="search-input"
            name="scan_mode"
            defaultValue={defaults?.scan_mode ?? 'manual'}
          >
            <option value="manual">manual</option>
            <option value="scheduled">scheduled</option>
            <option value="watch">watch</option>
          </select>
        </label>

        <label className="form-field">
          <span>Trust level</span>
          <select
            className="search-input"
            name="trust_level"
            defaultValue={defaults?.trust_level ?? 'normal'}
          >
            <option value="low">low</option>
            <option value="normal">normal</option>
            <option value="high">high</option>
          </select>
        </label>

        <label className="form-field">
          <span>Priority</span>
          <input
            className="search-input"
            type="number"
            min={0}
            name="priority"
            defaultValue={defaults?.priority ?? 100}
            required
          />
        </label>

        <label className="form-field full-width">
          <span>Заметки</span>
          <textarea
            className="search-input admin-textarea"
            name="notes"
            defaultValue={defaults?.notes ?? ''}
            placeholder="Например: основной архив книг на NAS, обновляется вручную"
          />
        </label>
      </div>

      <div className="form-actions">
        <button type="submit" className="button">
          Создать источник
        </button>
      </div>
    </form>
  );
}
