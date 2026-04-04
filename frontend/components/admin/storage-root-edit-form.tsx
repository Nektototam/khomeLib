"use client";

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import type { StorageRootDto } from '@/lib/types/admin';
import {
  type StorageRootUpdateFormValues,
  storageRootUpdateFormSchema,
} from '@/lib/schemas/storage-root';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

type StorageRootEditFormProps = {
  storageRoot: StorageRootDto;
  action: (formData: FormData) => void | Promise<void>;
};

export function StorageRootEditForm({ storageRoot, action }: StorageRootEditFormProps) {
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StorageRootUpdateFormValues>({
    resolver: zodResolver(storageRootUpdateFormSchema),
    defaultValues: {
      name: storageRoot.name,
      is_enabled: String(storageRoot.is_enabled) as 'true' | 'false',
      scan_mode: storageRoot.scan_mode,
      trust_level: storageRoot.trust_level,
      priority: storageRoot.priority,
    },
  });

  const onSubmit = handleSubmit((values) => {
    const formData = new FormData();
    formData.set('storage_root_id', storageRoot.id);
    formData.set('return_path', `/admin/storage-roots/${storageRoot.id}`);
    formData.set('name', values.name);
    formData.set('is_enabled', values.is_enabled);
    formData.set('scan_mode', values.scan_mode);
    formData.set('trust_level', values.trust_level);
    formData.set('priority', String(values.priority));

    startTransition(async () => {
      await action(formData);
    });
  });

  return (
    <form onSubmit={onSubmit} className="panel panel-content stack admin-form" noValidate>
      <span className="kicker">storage root settings</span>
      <h2 className="card-title">Настройки источника</h2>
      <p className="card-summary admin-section-summary">
        Меняйте режим работы, статус и приоритет источника без потери его истории и накопленной статистики.
      </p>

      <div className="form-grid two-columns">
        <label className="form-field">
          <span>Название</span>
          <Input type="text" aria-invalid={errors.name ? 'true' : 'false'} {...register('name')} />
          <small className="form-helper">Название, под которым источник виден в dashboard, jobs и списке storage roots.</small>
          {errors.name ? <small className="form-error-text">{errors.name.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Статус</span>
          <Select aria-invalid={errors.is_enabled ? 'true' : 'false'} {...register('is_enabled')}>
            <option value="true">enabled</option>
            <option value="false">disabled</option>
          </Select>
          <small className="form-helper">Disabled-источники не участвуют в массовом сканировании.</small>
          {errors.is_enabled ? <small className="form-error-text">{errors.is_enabled.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Режим scan</span>
          <Select aria-invalid={errors.scan_mode ? 'true' : 'false'} {...register('scan_mode')}>
            <option value="manual">manual</option>
            <option value="scheduled">scheduled</option>
            <option value="watch">watch</option>
          </Select>
          <small className="form-helper">Позволяет быстро адаптировать источник под ручной, регулярный или наблюдаемый режим.</small>
          {errors.scan_mode ? <small className="form-error-text">{errors.scan_mode.message}</small> : null}
        </label>

        <label className="form-field">
          <span>Trust level</span>
          <Select aria-invalid={errors.trust_level ? 'true' : 'false'} {...register('trust_level')}>
            <option value="low">low</option>
            <option value="normal">normal</option>
            <option value="high">high</option>
          </Select>
          <small className="form-helper">Уровень доверия помогает отделять экспериментальные источники от основных библиотечных корней.</small>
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
          <small className="form-helper">Используйте приоритет для явного порядка операторской обработки.</small>
          {errors.priority ? <small className="form-error-text">{errors.priority.message}</small> : null}
        </label>

        <div className="form-field">
          <span>Тип источника</span>
          <Input className="form-readonly-value muted" type="text" value={storageRoot.source_type} readOnly />
          <small className="form-helper">Тип задаётся при создании и здесь показывается только для контекста.</small>
        </div>

        <label className="form-field full-width">
          <span>Путь</span>
          <Input className="form-readonly-value" type="text" value={storageRoot.root_path} readOnly />
          <small className="form-helper">Путь зафиксирован для этого источника и нужен как стабильная точка сканирования.</small>
        </label>
      </div>

      <div className="form-actions">
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Сохраняем настройки…' : 'Сохранить настройки'}
        </Button>
      </div>
    </form>
  );
}