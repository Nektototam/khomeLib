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
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Field, FieldLabel, FormActions, FormGrid } from '@/components/ui/form-layout';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

type StorageRootEditFormProps = {
  storageRoot: StorageRootDto;
  action: (formData: FormData) => void | Promise<void>;
};

export function StorageRootEditForm({ storageRoot, action }: Readonly<StorageRootEditFormProps>) {
  const [isPending, startTransition] = useTransition();
  const form = useForm<StorageRootUpdateFormValues>({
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

  const onSubmit = form.handleSubmit((values) => {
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
    <Form {...form}>
      <Card asChild className="grid gap-5 p-6">
        <form onSubmit={onSubmit} noValidate>
          <span className="kicker">storage root settings</span>
          <h2 className="card-title">Настройки источника</h2>
          <p className="card-summary admin-section-summary">
            Меняйте режим работы, путь, статус и приоритет источника без потери его истории и
            накопленной статистики.
          </p>

          <FormGrid columns="two">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Название</FormLabel>
                  <FormControl>
                    <Input type="text" {...field} />
                  </FormControl>
                  <FormDescription>
                    Название, под которым источник виден в dashboard, jobs и списке storage roots.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="is_enabled"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Статус</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="true">enabled</option>
                      <option value="false">disabled</option>
                    </Select>
                  </FormControl>
                  <FormDescription>Disabled-источники не участвуют в массовом сканировании.</FormDescription>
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
                    Позволяет быстро адаптировать источник под ручной, регулярный или наблюдаемый
                    режим.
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
                    Уровень доверия помогает отделять экспериментальные источники от основных
                    библиотечных корней.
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
                    Используйте приоритет для явного порядка операторской обработки.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Field>
              <FieldLabel>Тип источника</FieldLabel>
              <Input
                className="bg-[rgba(247,245,241,0.95)] text-muted"
                type="text"
                value={storageRoot.source_type}
                readOnly
              />
              <p className="text-sm leading-[1.45] text-muted">
                Тип задаётся при создании и здесь показывается только для контекста.
              </p>
            </Field>

            <FormField
              control={form.control}
              name="root_path"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Путь</FormLabel>
                  <FormControl>
                    <Input type="text" {...field} />
                  </FormControl>
                  <FormDescription>
                    Как в Проводнике: {String.raw`\\сервер\шара\папка`}. Слэши удваивать не нужно.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormGrid>

          <FormActions>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Сохраняем настройки…' : 'Сохранить настройки'}
            </Button>
          </FormActions>
        </form>
      </Card>
    </Form>
  );
}
