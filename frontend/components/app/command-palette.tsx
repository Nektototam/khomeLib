'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useRouter } from 'next/navigation';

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
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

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
    if (!open) {
      return;
    }
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
  }, [open]);

  const commands = useMemo(
    () => buildCommands(query, isAuthenticated),
    [query, isAuthenticated],
  );

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(0, commands.length - 1)));
  }, [commands.length]);

  const close = useCallback(() => setOpen(false), []);

  const runCommand = useCallback(
    (command: PaletteCommand) => {
      setOpen(false);
      command.run(router, query.trim());
    },
    [router, query],
  );

  function onInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, commands.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const command = commands[activeIndex];
      if (command) {
        runCommand(command);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div className="command-palette-overlay" role="presentation" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Быстрый поиск и команды"
        className="command-palette"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder="Найти книгу, открыть раздел или спросить…"
          aria-label="Запрос для быстрого поиска"
          className="command-palette-input"
        />
        <ul role="listbox" aria-label="Команды" className="command-palette-list">
          {commands.length === 0 ? (
            <li className="command-palette-empty">Ничего не найдено</li>
          ) : (
            commands.map((command, index) => (
              <li key={command.id} role="option" aria-selected={index === activeIndex}>
                <button
                  type="button"
                  className={
                    index === activeIndex
                      ? 'command-palette-item is-active'
                      : 'command-palette-item'
                  }
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => runCommand(command)}
                >
                  <span className="command-palette-item-label">{command.label}</span>
                  {command.hint ? (
                    <span className="command-palette-item-hint">{command.hint}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
        <p className="command-palette-footer">
          Enter — открыть · ↑↓ — выбрать · Esc — закрыть
        </p>
      </div>
    </div>
  );
}
