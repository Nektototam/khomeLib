'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import type { StorageRootCreateInput } from '@/lib/types/admin';
import {
  type StorageRootCreateFormValues,
  storageRootCreateFormSchema,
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
import { Textarea } from '@/components/ui/textarea';

type StorageRootFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  errorMessage?: string | null;
  defaults?: Partial<StorageRootCreateInput>;
};

export function StorageRootForm({ action, errorMessage, defaults }: StorageRootFormProps) {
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
    <Card asChild className="grid gap-5 p-6">
      <form onSubmit={onSubmit} noValidate>
        <span className="kicker">new storage root</span>
        <h2 className="detail-title">Подключить новый источник</h2>
        {errorMessage ? (
          <p className="text-sm leading-relaxed text-[var(--danger)]">{errorMessage}</p>
        ) : (
          <p className="text-muted leading-relaxed">
            Добавьте NAS share, локальную папку или отдельный каталог документов для следующего
            scan.
          </p>
        )}

        <section className="stack compact-gap">
          <h3 className="card-title">Основные параметры</h3>
          <p className="card-summary admin-section-summary">
            Эти поля определяют, как источник будет отображаться в операторской консоли и в каком
            режиме попадёт в очередь обработки.
          </p>
        </section>

        <FormGrid columns="two">
          <FormField>
            <FormLabel>Название</FormLabel>
            <Input
              type="text"
              placeholder="Main NAS Library"
              aria-invalid={errors.name ? 'true' : 'false'}
              {...register('name')}
            />
            <FormHint>Понятное операторское имя для dashboard и scan jobs.</FormHint>
            {errors.name ? <FormError>{errors.name.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Тип источника</FormLabel>
            <Select
              aria-invalid={errors.source_type ? 'true' : 'false'}
              {...register('source_type')}
            >
              <option value="nas">NAS</option>
              <option value="local">Local</option>
              <option value="external">External</option>
              <option value="documents">Documents</option>
            </Select>
            <FormHint>
              Тип помогает понимать происхождение данных и сценарий работы с ними.
            </FormHint>
            {errors.source_type ? <FormError>{errors.source_type.message}</FormError> : null}
          </FormField>

          <FormField fullWidth>
            <FormLabel>Путь</FormLabel>
            <Input
              type="text"
              placeholder="Z:\\fb2.Flibusta.Net\\ or D:\\Docs\\Research"
              aria-invalid={errors.root_path ? 'true' : 'false'}
              {...register('root_path')}
            />
            <FormHint>Например, mapped drive на NAS или локальный каталог с документами.</FormHint>
            {errors.root_path ? <FormError>{errors.root_path.message}</FormError> : null}
          </FormField>

          <FormField>
            <FormLabel>Режим scan</FormLabel>
            <Select aria-invalid={errors.scan_mode ? 'true' : 'false'} {...register('scan_mode')}>
              <option value="manual">manual</option>
              <option value="scheduled">scheduled</option>
              <option value="watch">watch</option>
            </Select>
            <FormHint>
              Определяет, как источник должен участвовать в последующих scan jobs.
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
              Влияет на будущие правила обработки и приоритет операторского внимания.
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
            <FormHint>Меньшее число можно использовать для более приоритетных источников.</FormHint>
            {errors.priority ? <FormError>{errors.priority.message}</FormError> : null}
          </FormField>

          <FormField fullWidth>
            <FormLabel>Заметки</FormLabel>
            <Textarea
              className="admin-textarea"
              placeholder="Например: основной архив книг на NAS, обновляется вручную"
              aria-invalid={errors.notes ? 'true' : 'false'}
              {...register('notes')}
            />
            <FormHint>
              Короткое пояснение для оператора: что это за источник и как с ним работать.
            </FormHint>
            {errors.notes ? <FormError>{errors.notes.message}</FormError> : null}
          </FormField>
        </FormGrid>

        <FormActions>
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Создаём источник…' : 'Создать источник'}
          </Button>
        </FormActions>
      </form>
    </Card>
  );
}
