"use client";

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import type { StorageRootCreateInput } from '@/lib/types/admin';
import {
  type StorageRootCreateFormValues,
  storageRootCreateFormSchema,
} from '@/lib/schemas/storage-root';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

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
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StorageRootCreateFormValues>({
    resolver: zodResolver(storageRootCreateFormSchema),
    defaultValues: {
      name: defaults?.name ?? '',
      source_type: defaults?.source_type ?? 'nas',
      root_path: defaults?.root_path ?? '',
      scan_mode: defaults?.scan_mode ?? 'manual',
      trust_level: defaults?.trust_level ?? 'normal',
      priority: defaults?.priority ?? 100,
      notes: defaults?.notes ?? '',
    },
  });

  const onSubmit = handleSubmit((values) => {
    const formData = new FormData();
    formData.set('name', values.name);
    formData.set('source_type', values.source_type);
    formData.set('root_path', values.root_path);
    formData.set('scan_mode', values.scan_mode);
    formData.set('trust_level', values.trust_level);
    formData.set('priority', String(values.priority));
    formData.set('notes', values.notes?.trim() ?? '');

    startTransition(async () => {
      await action(formData);
    });
  });

  return (
    <form onSubmit={onSubmit} className="panel panel-content stack admin-form" noValidate>
      <span className="kicker">new storage root</span>
      <h2 className="detail-title">Подключить новый источник</h2>
      {errorMessage ? (
        <p className="muted admin-form-error">{errorMessage}</p>
      ) : (
        <p className="muted">
          Добавьте NAS share, локальную папку или отдельный каталог документов для следующего scan.
        </p>
      )}

      <section className="stack compact-gap">
        <h3 className="card-title">Основные параметры</h3>
        <p className="card-summary admin-section-summary">
          Эти поля определяют, как источник будет отображаться в операторской консоли и в каком режиме попадёт в очередь обработки.
        </p>
      </section>

      <div className="form-grid two-columns">
        <label className="form-field">
          <span>Название</span>
          <Input
            type="text"
            placeholder="Main NAS Library"
            aria-invalid={errors.name ? 'true' : 'false'}
            {...register('name')}
          />
          <small className="form-helper">Понятное операторское имя для dashboard и scan jobs.</small>
          {errors.name ? <small className="form-error-text">{errors.name.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Тип источника</span>
          <Select
            aria-invalid={errors.source_type ? 'true' : 'false'}
            {...register('source_type')}
          >
            <option value="nas">NAS</option>
            <option value="local">Local</option>
            <option value="external">External</option>
            <option value="documents">Documents</option>
          </Select>
          <small className="form-helper">Тип помогает понимать происхождение данных и сценарий работы с ними.</small>
          {errors.source_type ? <small className="form-error-text">{errors.source_type.message}</small> : null}
        </label>

        <label className="form-field full-width">
          <span>Путь</span>
          <Input
            type="text"
            placeholder="Z:\\fb2.Flibusta.Net\\ or D:\\Docs\\Research"
            aria-invalid={errors.root_path ? 'true' : 'false'}
            {...register('root_path')}
          />
          <small className="form-helper">Например, mapped drive на NAS или локальный каталог с документами.</small>
          {errors.root_path ? <small className="form-error-text">{errors.root_path.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Режим scan</span>
          <Select
            aria-invalid={errors.scan_mode ? 'true' : 'false'}
            {...register('scan_mode')}
          >
            <option value="manual">manual</option>
            <option value="scheduled">scheduled</option>
            <option value="watch">watch</option>
          </Select>
          <small className="form-helper">Определяет, как источник должен участвовать в последующих scan jobs.</small>
          {errors.scan_mode ? <small className="form-error-text">{errors.scan_mode.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Trust level</span>
          <Select
            aria-invalid={errors.trust_level ? 'true' : 'false'}
            {...register('trust_level')}
          >
            <option value="low">low</option>
            <option value="normal">normal</option>
            <option value="high">high</option>
          </Select>
          <small className="form-helper">Влияет на будущие правила обработки и приоритет операторского внимания.</small>
          {errors.trust_level ? <small className="form-error-text">{errors.trust_level.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Priority</span>
          <Input
            type="number"
            min={0}
            aria-invalid={errors.priority ? 'true' : 'false'}
            {...register('priority', { valueAsNumber: true })}
          />
          <small className="form-helper">Меньшее число можно использовать для более приоритетных источников.</small>
          {errors.priority ? <small className="form-error-text">{errors.priority.message}</small> : null}
        </label>

        <label className="form-field full-width">
          <span>Заметки</span>
          <Textarea
            className="admin-textarea"
            placeholder="Например: основной архив книг на NAS, обновляется вручную"
            aria-invalid={errors.notes ? 'true' : 'false'}
            {...register('notes')}
          />
          <small className="form-helper">Короткое пояснение для оператора: что это за источник и как с ним работать.</small>
          {errors.notes ? <small className="form-error-text">{errors.notes.message}</small> : null}
        </label>
      </div>

      <div className="form-actions">
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Создаём источник…' : 'Создать источник'}
        </Button>
      </div>
    </form>
  );
}
