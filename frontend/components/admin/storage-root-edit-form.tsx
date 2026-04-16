'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import type { StorageRootDto } from '@/lib/types/admin';
import {
  type StorageRootUpdateFormValues,
  storageRootUpdateFormSchema,
} from '@/lib/schemas/storage-root';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  FormActions,
  FormError,
  FormField,
  FormGrid,
  FormHint,
  FormLabel,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

type StorageRootEditFormProps = {
  storageRoot: StorageRootDto;
  action: (formData: FormData) => void | Promise<void>;
};

export function StorageRootEditForm(
  { storageRoot, action }: Readonly<StorageRootEditFormProps>,
) {
  const [isPending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StorageRootUpdateFormValues>({
    resolver: zodResolver(storageRootUpdateFormSchema),
    defaultValues: {
      name: storageRoot.name,
      root_path: storageRoot.root_path,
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
    formData.set('root_path', values.root_path);
    formData.set('is_enabled', values.is_enabled);
    formData.set('scan_mode', values.scan_mode);
    formData.set('trust_level', values.trust_level);
    formData.set('priority', String(values.priority));

    startTransition(async () => {
      await action(formData);
    });
  });

  return (
    <Card asChild className="grid gap-5 p-6">
      <form onSubmit={onSubmit} noValidate>
        <span className="kicker">storage root settings</span>
        <h2 className="card-title">Настройки источника</h2>
        <p className="card-summary admin-section-summary">
          Меняйте режим работы, путь, статус и приоритет источника без потери его истории и
          накопленной статистики.
        </p>

        <FormGrid columns="two">
          <FormField>
            <FormLabel>Название</FormLabel>
            <Input
              type="text"
              aria-invalid={errors.name ? 'true' : 'false'}
              {...register('name')}
            />
            <FormHint>
              Название, под которым источник виден в dashboard, jobs и списке storage roots.
            </FormHint>
            {errors.name ? <FormError>{errors.name.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Статус</FormLabel>
            <Select aria-invalid={errors.is_enabled ? 'true' : 'false'} {...register('is_enabled')}>
              <option value="true">enabled</option>
              <option value="false">disabled</option>
            </Select>
            <FormHint>Disabled-источники не участвуют в массовом сканировании.</FormHint>
            {errors.is_enabled ? <FormError>{errors.is_enabled.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Режим scan</FormLabel>
            <Select aria-invalid={errors.scan_mode ? 'true' : 'false'} {...register('scan_mode')}>
              <option value="manual">manual</option>
              <option value="scheduled">scheduled</option>
              <option value="watch">watch</option>
            </Select>
            <FormHint>
              Позволяет быстро адаптировать источник под ручной, регулярный или наблюдаемый режим.
            </FormHint>
            {errors.scan_mode ? <FormError>{errors.scan_mode.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Trust level</FormLabel>
            <Select
              aria-invalid={errors.trust_level ? 'true' : 'false'}
              {...register('trust_level')}
            >
              <option value="low">low</option>
              <option value="normal">normal</option>
              <option value="high">high</option>
            </Select>
            <FormHint>
              Уровень доверия помогает отделять экспериментальные источники от основных библиотечных
              корней.
            </FormHint>
            {errors.trust_level ? <FormError>{errors.trust_level.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Priority</FormLabel>
            <Input
              type="number"
              min={0}
              aria-invalid={errors.priority ? 'true' : 'false'}
              {...register('priority', { valueAsNumber: true })}
            />
            <FormHint>Используйте приоритет для явного порядка операторской обработки.</FormHint>
            {errors.priority ? <FormError>{errors.priority.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Тип источника</FormLabel>
            <Input
              className="bg-[rgba(247,245,241,0.95)] text-muted"
              type="text"
              value={storageRoot.source_type}
              readOnly
            />
            <FormHint>
              Тип задаётся при создании и здесь показывается только для контекста.
            </FormHint>
          </FormField>

          <FormField fullWidth>
            <FormLabel>Путь</FormLabel>
            <Input
              type="text"
              aria-invalid={errors.root_path ? 'true' : 'false'}
              {...register('root_path')}
            />
            <FormHint>
              Можно исправить путь после переноса NAS mount, восстановления БД или смены хоста.
            </FormHint>
            {errors.root_path ? <FormError>{errors.root_path.message}</FormError> : null}
          </FormField>
        </FormGrid>

        <FormActions>
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Сохраняем настройки…' : 'Сохранить настройки'}
          </Button>
        </FormActions>
      </form>
    </Card>
  );
}
