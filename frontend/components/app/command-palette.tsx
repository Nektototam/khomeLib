'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';

// E.3 "быстрый путь не наказывается": a global command palette that reaches the
// catalog and personal search in one step, bypassing the conversation. Other
// surfaces open it by dispatching this event; the global Ctrl/Cmd+K shortcut
// toggles it from anywhere.
export const OPEN_COMMAND_PALETTE_EVENT = 'khomelib:open-command-palette';

type AppRouterInstance = ReturnType<typeof useRouter>;

type PaletteCommand = {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: (router: AppRouterInstance, query: string) => void;
};

function withQuery(path: string, query: string): string {
  return query ? `${path}?q=${encodeURIComponent(query)}` : path;
}

function buildCommands(query: string, isAuthenticated: boolean): PaletteCommand[] {
  const trimmed = query.trim();
  const commands: PaletteCommand[] = [];

  // Query-driven fast paths (known-item / faceted search) come first so a typed
  // intent is always one Enter away — no full chat tool-loop required.
  if (trimmed) {
    commands.push({
      id: 'search-catalog',
      label: `Искать в каталоге: «${trimmed}»`,
      hint: 'Прямой результат',
      run: (router, q) => router.push(withQuery('/catalog', q)),
    });
    if (isAuthenticated) {
      commands.push({
        id: 'search-personal',
        label: `Личный поиск: «${trimmed}»`,
        hint: 'По вашей библиотеке',
        run: (router, q) => router.push(withQuery('/me/search', q)),
      });
    }
    commands.push({
      id: 'ask-chat',
      label: `Спросить Аристотеля: «${trimmed}»`,
      hint: 'Открыть чат',
      run: (router, q) => router.push(`/?ask=${encodeURIComponent(q)}`),
    });
  }

  const navCommands: PaletteCommand[] = [
    {
      id: 'nav-catalog',
      label: 'Каталог',
      hint: 'Все книги и фасеты',
      keywords: 'каталог книги поиск фасеты catalog',
      run: (router) => router.push('/catalog'),
    },
    {
      id: 'nav-chat',
      label: 'Чат с Аристотелем',
      hint: 'Начать разговор',
      keywords: 'чат разговор аристотель chat',
      run: (router) => router.push('/'),
    },
    {
      id: 'nav-home',
      label: 'Обзор библиотеки',
      hint: 'Домашняя страница',
      keywords: 'обзор главная домашняя home',
      run: (router) => router.push('/home'),
    },
    {
      id: 'nav-lyceum',
      label: 'Ликей',
      hint: 'Учебное пространство',
      keywords: 'ликей lyceum',
      run: (router) => router.push('/lyceum'),
    },
  ];

  if (isAuthenticated) {
    navCommands.push(
      {
        id: 'nav-personal-search',
        label: 'Личный поиск',
        hint: 'Только ваша библиотека',
        keywords: 'личный поиск моя библиотека me search',
        run: (router) => router.push('/me/search'),
      },
      {
        id: 'nav-me',
        label: 'Моё чтение',
        hint: 'Личный кабинет',
        keywords: 'моё чтение профиль кабинет me',
        run: (router) => router.push('/me'),
      },
    );
  }

  const needle = trimmed.toLowerCase();
  const matchingNav = needle
    ? navCommands.filter(
        (command) =>
          command.label.toLowerCase().includes(needle) ||
          (command.keywords?.toLowerCase().includes(needle) ?? false),
      )
    : navCommands;

  return [...commands, ...matchingNav];
}

type CommandPaletteProps = {
  isAuthenticated: boolean;
};

export function CommandPalette({ isAuthenticated }: Readonly<CommandPaletteProps>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    function onOpenRequest() {
      setOpen(true);
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenRequest);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenRequest);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
    }
  }, [open]);

  const commands = useMemo(
    () => buildCommands(query, isAuthenticated),
    [query, isAuthenticated],
  );

  const runCommand = useCallback(
    (command: PaletteCommand) => {
      setOpen(false);
      command.run(router, query.trim());
    },
    [router, query],
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="command-palette-dialog" aria-label="Быстрый поиск и команды">
        <DialogTitle className="sr-only">Быстрый поиск и команды</DialogTitle>
        <DialogDescription className="sr-only">
          Поиск по каталогу, переход к разделам и быстрый вопрос Аристотелю.
        </DialogDescription>
        <Command
          label="Быстрый поиск и команды"
          shouldFilter={false}
          loop
          className="command-palette"
        >
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="Найти книгу, открыть раздел или спросить…"
            aria-label="Запрос для быстрого поиска"
            className="command-palette-input"
          />
          <Command.List aria-label="Команды" className="command-palette-list">
            {commands.length === 0 ? (
              <div className="command-palette-empty">Ничего не найдено</div>
            ) : (
              commands.map((command) => (
                <Command.Item
                  key={command.id}
                  value={command.id}
                  onSelect={() => runCommand(command)}
                  className="command-palette-item"
                >
                  <span className="command-palette-item-label">{command.label}</span>
                  {command.hint ? (
                    <span className="command-palette-item-hint">{command.hint}</span>
                  ) : null}
                </Command.Item>
              ))
            )}
          </Command.List>
          <p className="command-palette-footer">
            Enter — открыть · ↑↓ — выбрать · Esc — закрыть
          </p>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
