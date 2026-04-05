'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { ChevronDown } from 'lucide-react';

import { LogoutButton } from '@/components/auth/logout-button';
import { Button } from '@/components/ui/button';
import type { UserSummary } from '@/lib/types/auth';
import { cn } from '@/lib/utils';

type AccountMenuProps = {
  currentUser: UserSummary | null;
};

function getAccountLabel(currentUser: UserSummary | null): string {
  if (!currentUser) {
    return 'Аноним';
  }

  return currentUser.is_admin ? `${currentUser.username} · admin` : currentUser.username;
}

function getAccountHref(currentUser: UserSummary | null): string {
  return currentUser ? '/me' : '/login';
}

function getAccountDescription(currentUser: UserSummary | null): string {
  if (!currentUser) {
    return 'Гость без активной сессии';
  }

  return currentUser.is_admin ? 'Администратор библиотеки' : 'Авторизованный читатель';
}

export function AccountMenu({ currentUser }: AccountMenuProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const isAccountRoute = pathname === '/login'
    || pathname === '/register'
    || pathname === '/me'
    || pathname.startsWith('/admin');

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div className={cn('account-menu', isOpen ? 'account-menu-open' : undefined)} ref={rootRef}>
      <Button asChild variant={isAccountRoute ? 'default' : 'secondary'}>
        <Link href={getAccountHref(currentUser)} className="account-menu-primary-link">
          {getAccountLabel(currentUser)}
        </Link>
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="account-menu-toggle"
        aria-label={isOpen ? 'Скрыть меню аккаунта' : 'Открыть меню аккаунта'}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={() => setIsOpen((value) => !value)}
      >
        <ChevronDown className={cn('account-menu-toggle-icon', isOpen ? 'account-menu-toggle-icon-open' : undefined)} />
      </Button>

      {isOpen ? (
        <div className="account-menu-panel panel panel-content stack" role="menu" aria-label="Меню аккаунта">
          <div className="account-menu-heading">
            <strong>{getAccountLabel(currentUser)}</strong>
            <span className="muted">{getAccountDescription(currentUser)}</span>
          </div>

          <div className="account-menu-list">
            {currentUser ? (
              <>
                <Button asChild variant="ghost" className="account-menu-item">
                  <Link href="/me" role="menuitem">
                    Личный кабинет
                  </Link>
                </Button>
                {currentUser.is_admin ? (
                  <Button asChild variant="ghost" className="account-menu-item">
                    <Link href="/admin/storage-roots" role="menuitem">
                      Операторская консоль
                    </Link>
                  </Button>
                ) : null}
                <LogoutButton
                  redirectTo="/"
                  variant="ghost"
                  className="account-menu-item"
                />
              </>
            ) : (
              <>
                <Button asChild variant="ghost" className="account-menu-item">
                  <Link href="/login" role="menuitem">
                    Войти
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="account-menu-item">
                  <Link href="/register" role="menuitem">
                    Создать аккаунт
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}