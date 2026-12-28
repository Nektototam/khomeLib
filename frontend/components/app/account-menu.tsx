'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { logoutAccount } from '@/lib/api/auth';
import type { UserSummary } from '@/lib/types/auth';
import { cn } from '@/lib/utils';

type AccountMenuProps = {
  currentUser: UserSummary | null;
  appVersionLabel?: string;
  onOpenVersionDialog?: () => void;
};

function getAccountLabel(currentUser: UserSummary | null): string {
  if (!currentUser) {
    return 'Аноним';
  }

  return currentUser.is_admin ? `${currentUser.username} · admin` : currentUser.username;
}

function getAccountDescription(currentUser: UserSummary | null): string {
  if (!currentUser) {
    return 'Гость без активной сессии';
  }

  return currentUser.is_admin ? 'Администратор библиотеки' : 'Авторизованный читатель';
}

export function AccountMenu({
  currentUser,
  appVersionLabel,
  onOpenVersionDialog,
}: AccountMenuProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAccountRoute =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/me' ||
    pathname.startsWith('/me/') ||
    pathname.startsWith('/admin');

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logoutAccount();
      setIsOpen(false);
      router.replace('/');
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="account-menu">
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant={isAccountRoute ? 'default' : 'secondary'}
            size="sm"
            className="account-menu-toggle"
            aria-label={isOpen ? 'Скрыть меню аккаунта' : 'Открыть меню аккаунта'}
          >
            <span className="account-menu-label">{getAccountLabel(currentUser)}</span>
            <ChevronDown
              className={cn(
                'account-menu-toggle-icon',
                isOpen ? 'account-menu-toggle-icon-open' : undefined,
              )}
            />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent className="account-menu-panel" align="end" sideOffset={10}>
          <DropdownMenuLabel className="account-menu-heading">
            <strong>{getAccountLabel(currentUser)}</strong>
            <span className="muted">{getAccountDescription(currentUser)}</span>
          </DropdownMenuLabel>

          <div className="account-menu-list">
            {currentUser ? (
              <>
                <DropdownMenuItem asChild className="account-menu-item">
                  <Link href="/me">Личный кабинет</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="account-menu-item">
                  <Link href="/me/search">Личный поиск</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="account-menu-item">
                  <Link href="/lyceum">Лицей</Link>
                </DropdownMenuItem>
                {currentUser.is_admin ? (
                  <>
                    <DropdownMenuItem asChild className="account-menu-item">
                      <Link href="/admin">Операторская консоль</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="account-menu-item">
                      <Link href="/admin/eval">Оценка качества</Link>
                    </DropdownMenuItem>
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="account-menu-item"
                  disabled={isLoggingOut}
                  onSelect={() => {
                    void handleLogout();
                  }}
                >
                  {isLoggingOut ? 'Выходим…' : 'Выйти'}
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem asChild className="account-menu-item">
                  <Link href="/login">Войти</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="account-menu-item">
                  <Link href="/register">Создать аккаунт</Link>
                </DropdownMenuItem>
              </>
            )}
            {onOpenVersionDialog ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="account-menu-item account-menu-version-item"
                  onSelect={onOpenVersionDialog}
                >
                  <span>О приложении</span>
                  {appVersionLabel ? (
                    <span className="account-menu-version">{appVersionLabel}</span>
                  ) : null}
                </DropdownMenuItem>
              </>
            ) : null}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
