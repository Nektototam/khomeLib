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
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { FormActions, FormGrid } from '@/components/ui/form-layout';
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
  const form = useForm<StorageRootCreateFormValues>({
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

  const onSubmit = form.handleSubmit((values) => {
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
    <Form {...form}>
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
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Название</FormLabel>
                  <FormControl>
                    <Input type="text" placeholder="Main NAS Library" {...field} />
                  </FormControl>
                  <FormDescription>
                    Понятное операторское имя для dashboard и scan jobs.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="source_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Тип источника</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="nas">NAS</option>
                      <option value="local">Local</option>
                      <option value="external">External</option>
                      <option value="documents">Documents</option>
                    </Select>
                  </FormControl>
                  <FormDescription>
                    Тип помогает понимать происхождение данных и сценарий работы с ними.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="root_path"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Путь</FormLabel>
                  <FormControl>
                    <Input
                      type="text"
                      placeholder={String.raw`\\NAS\share\folder or D:\Docs\Research`}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Как в Проводнике Windows: {String.raw`\\сервер\шара\папка`}. Слэши удваивать не
                    нужно.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="scan_mode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Режим scan</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="manual">manual</option>
                      <option value="scheduled">scheduled</option>
                      <option value="watch">watch</option>
                    </Select>
                  </FormControl>
                  <FormDescription>
                    Определяет, как источник должен участвовать в последующих scan jobs.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="trust_level"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Trust level</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="low">low</option>
                      <option value="normal">normal</option>
                      <option value="high">high</option>
                    </Select>
                  </FormControl>
                  <FormDescription>
                    Влияет на будущие правила обработки и приоритет операторского внимания.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="priority"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Priority</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={0}
                      {...field}
                      onChange={(event) => field.onChange(event.target.valueAsNumber)}
                    />
                  </FormControl>
                  <FormDescription>
                    Меньшее число можно использовать для более приоритетных источников.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Заметки</FormLabel>
                  <FormControl>
                    <Textarea
                      className="admin-textarea"
                      placeholder="Например: основной архив книг на NAS, обновляется вручную"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Короткое пояснение для оператора: что это за источник и как с ним работать.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormGrid>

          <FormActions>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Создаём источник…' : 'Создать источник'}
            </Button>
          </FormActions>
        </form>
      </Card>
    </Form>
  );
}
