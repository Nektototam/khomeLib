'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { logoutAccount } from '@/lib/api/auth';
import { Button } from '@/components/ui/button';

type ButtonVariant = 'default' | 'secondary' | 'ghost';
type ButtonSize = 'default' | 'sm' | 'lg';

type LogoutButtonProps = {
  redirectTo?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  label?: string;
};

export function LogoutButton({
  redirectTo = '/',
  variant = 'secondary',
  size = 'default',
  className,
  label = 'Выйти',
}: LogoutButtonProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleLogout() {
    setIsSubmitting(true);
    try {
      await logoutAccount();
      router.replace(redirectTo);
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={handleLogout}
      disabled={isSubmitting}
    >
      {isSubmitting ? 'Выходим…' : label}
    </Button>
  );
}
