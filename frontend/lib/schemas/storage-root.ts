import { z } from 'zod';

const sourceTypeSchema = z.enum(['nas', 'local', 'external', 'documents']);
const scanModeSchema = z.enum(['manual', 'scheduled', 'watch']);
const trustLevelSchema = z.enum(['low', 'normal', 'high']);

export const storageRootCreateFormSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название источника.'),
  source_type: sourceTypeSchema,
  root_path: z.string().trim().min(1, 'Укажите путь к источнику.'),
  scan_mode: scanModeSchema,
  trust_level: trustLevelSchema,
  priority: z
    .number({ error: 'Priority должен быть числом.' })
    .int('Priority должен быть целым числом.')
    .min(0, 'Priority не может быть отрицательным.'),
  notes: z
    .string()
    .trim()
    .max(1000, 'Заметки не должны превышать 1000 символов.')
    .optional()
    .or(z.literal('')),
});

export const storageRootUpdateFormSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название источника.'),
  root_path: z.string().trim().min(1, 'Укажите путь к источнику.'),
  is_enabled: z.enum(['true', 'false']),
  scan_mode: scanModeSchema,
  trust_level: trustLevelSchema,
  priority: z
    .number({ error: 'Priority должен быть числом.' })
    .int('Priority должен быть целым числом.')
    .min(0, 'Priority не может быть отрицательным.'),
});

export type StorageRootCreateFormValues = z.infer<typeof storageRootCreateFormSchema>;
export type StorageRootUpdateFormValues = z.infer<typeof storageRootUpdateFormSchema>;
