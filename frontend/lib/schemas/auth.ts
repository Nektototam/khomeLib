import { z } from 'zod';

export const registerSchema = z.object({
  username: z.string().trim().min(1, 'Введите логин').max(64, 'Логин слишком длинный'),
  password: z.string().min(8, 'Пароль должен содержать минимум 8 символов'),
});

export const loginSchema = registerSchema;

export type RegisterFormValues = z.infer<typeof registerSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
