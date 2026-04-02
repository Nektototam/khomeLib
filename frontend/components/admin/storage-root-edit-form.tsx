import type { StorageRootDto } from '@/lib/types/admin';

type StorageRootEditFormProps = {
  storageRoot: StorageRootDto;
  action: (formData: FormData) => void | Promise<void>;
};

export function StorageRootEditForm({ storageRoot, action }: StorageRootEditFormProps) {
  return (
    <form action={action} className="panel panel-content stack admin-form">
      <span className="kicker">storage root settings</span>
      <h2 className="card-title">Настройки источника</h2>

      <input type="hidden" name="storage_root_id" value={storageRoot.id} />
      <input type="hidden" name="return_path" value={`/admin/storage-roots/${storageRoot.id}`} />

      <div className="form-grid two-columns">
        <label className="form-field">
          <span>Название</span>
          <input className="search-input" type="text" name="name" defaultValue={storageRoot.name} />
        </label>

        <label className="form-field">
          <span>Статус</span>
          <select className="search-input" name="is_enabled" defaultValue={String(storageRoot.is_enabled)}>
            <option value="true">enabled</option>
            <option value="false">disabled</option>
          </select>
        </label>

        <label className="form-field">
          <span>Режим scan</span>
          <select className="search-input" name="scan_mode" defaultValue={storageRoot.scan_mode}>
            <option value="manual">manual</option>
            <option value="scheduled">scheduled</option>
            <option value="watch">watch</option>
          </select>
        </label>

        <label className="form-field">
          <span>Trust level</span>
          <select className="search-input" name="trust_level" defaultValue={storageRoot.trust_level}>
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
            defaultValue={storageRoot.priority}
          />
        </label>

        <div className="form-field">
          <span>Тип источника</span>
          <div className="search-input muted">{storageRoot.source_type}</div>
        </div>

        <label className="form-field full-width">
          <span>Путь</span>
          <input className="search-input" type="text" value={storageRoot.root_path} readOnly />
        </label>
      </div>

      <div className="form-actions">
        <button type="submit" className="button">Сохранить настройки</button>
      </div>
    </form>
  );
}