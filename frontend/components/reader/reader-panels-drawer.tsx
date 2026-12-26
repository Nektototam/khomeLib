'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Headphones,
  Highlighter,
  List,
  MessageSquareText,
  Search,
  Settings2,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { NoteDto } from '@/lib/types/notes';
import type {
  ReaderContentWidth,
  ReaderFontFamily,
  ReaderLineHeight,
  ReaderPreferencesV1,
  ReaderTextScale,
  ReaderTheme,
} from '@/lib/types/personalization';
import type { ReaderPersonalCopy, ReaderSavedPlace } from '@/lib/types/reader';
import type { FoliateTocItem } from '@/vendor/foliate-js/view.js';

import type { ReaderFlowMode } from './foliate-config';
import type { FoliateSearchGroup } from './foliate-reader-canvas';

export type ReaderDrawerTab = 'toc' | 'search' | 'notes' | 'settings';

type ReaderPanelsDrawerProps = Readonly<{
  open: boolean;
  activeTab: ReaderDrawerTab;
  onOpenChange: (open: boolean) => void;
  onTabChange: (tab: ReaderDrawerTab) => void;
  title: string;
  toc: FoliateTocItem[];
  activeTocHref: string | null;
  onSelectTocHref: (href: string) => void;
  searchQuery: string;
  searchGroups: FoliateSearchGroup[];
  isSearching: boolean;
  canSearch: boolean;
  onSearchQueryChange: (query: string) => void;
  onSubmitSearch: () => void;
  onClearSearch: () => void;
  onSelectSearchCfi: (cfi: string) => void;
  savedPlaces: ReaderSavedPlace[];
  notes: NoteDto[];
  onJumpToCfi: (cfi: string) => void;
  onRemoveSavedPlace: (id: string) => void;
  onDeleteNote: (noteId: string) => void;
  preferences: ReaderPreferencesV1;
  flowMode: ReaderFlowMode;
  canChangeFlow: boolean;
  onFlowModeChange: (flow: ReaderFlowMode) => void;
  onPreferencesChange: (patch: Partial<ReaderPreferencesV1>) => void;
  lyceumBookHref: string;
  personalCopy: ReaderPersonalCopy | null;
  isDeletingPersonalCopy: boolean;
  onDeletePersonalCopy: () => void;
  hasTtsCache?: boolean;
  isDeletingTtsCache?: boolean;
  onDeleteTtsCache?: () => void;
}>;

function SegmentedOption<TValue extends string>({
  label,
  value,
  options,
  onChange,
}: Readonly<{
  label: string;
  value: TValue;
  options: ReadonlyArray<{ value: TValue; label: string }>;
  onChange: (next: TValue) => void;
}>) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-[var(--muted)]">{label}</div>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[var(--surface-strong)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TocBranch({
  items,
  activeHref,
  depth = 0,
  onSelect,
}: Readonly<{
  items: FoliateTocItem[];
  activeHref: string | null;
  depth?: number;
  onSelect: (href: string) => void;
}>) {
  return (
    <ul className="space-y-0.5">
      {items.map((item, idx) => {
        const href = item.href;
        const isActive = Boolean(href && activeHref && href === activeHref);
        return (
          <li key={`${href ?? item.label}-${idx}`}>
            <button
              type="button"
              disabled={!href}
              onClick={() => {
                if (href) {
                  onSelect(href);
                }
              }}
              style={{ paddingLeft: `${12 + depth * 14}px` }}
              className={`w-full rounded-md py-2 pr-3 text-left text-sm transition-colors ${
                isActive
                  ? 'bg-[rgba(47,111,94,0.12)] font-semibold text-[var(--accent-strong)]'
                  : 'text-[var(--foreground)] hover:bg-[var(--surface-soft)]'
              } disabled:opacity-50`}
            >
              {item.label}
            </button>
            {item.subitems && item.subitems.length > 0 ? (
              <TocBranch
                items={item.subitems}
                activeHref={activeHref}
                depth={depth + 1}
                onSelect={onSelect}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const TAB_ITEMS: ReadonlyArray<{ id: ReaderDrawerTab; label: string; icon: typeof List }> = [
  { id: 'toc', label: 'Главы', icon: List },
  { id: 'search', label: 'Поиск', icon: Search },
  { id: 'notes', label: 'Заметки', icon: Bookmark },
  { id: 'settings', label: 'Вид', icon: Settings2 },
];

export function ReaderPanelsDrawer({
  open,
  activeTab,
  onOpenChange,
  onTabChange,
  title,
  toc,
  activeTocHref,
  onSelectTocHref,
  searchQuery,
  searchGroups,
  isSearching,
  canSearch,
  onSearchQueryChange,
  onSubmitSearch,
  onClearSearch,
  onSelectSearchCfi,
  savedPlaces,
  notes,
  onJumpToCfi,
  onRemoveSavedPlace,
  onDeleteNote,
  preferences,
  flowMode,
  canChangeFlow,
  onFlowModeChange,
  onPreferencesChange,
  lyceumBookHref,
  personalCopy,
  isDeletingPersonalCopy,
  onDeletePersonalCopy,
  hasTtsCache = false,
  isDeletingTtsCache = false,
  onDeleteTtsCache,
}: ReaderPanelsDrawerProps) {
  const [confirmDeleteCopy, setConfirmDeleteCopy] = useState(false);
  const [confirmDeleteTts, setConfirmDeleteTts] = useState(false);
  const totalSearchMatches = searchGroups.reduce((sum, group) => sum + group.subitems.length, 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        aria-label="Панель навигации и настроек чтения"
        className="reader-panels-sheet"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="min-w-0">
            <SheetTitle className="m-0 truncate text-sm font-semibold">{title}</SheetTitle>
            <SheetDescription className="sr-only">
              Оглавление, поиск по книге, закладки, заметки и настройки отображения.
            </SheetDescription>
          </div>
          <SheetClose asChild>
            <Button type="button" variant="ghost" size="sm" aria-label="Закрыть панель">
              <X className="h-4 w-4" />
            </Button>
          </SheetClose>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => onTabChange(value as ReaderDrawerTab)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList
            aria-label="Разделы панели чтения"
            className="grid grid-cols-4 gap-1 rounded-none border-b border-[var(--border)] bg-[var(--surface-soft)] p-1.5"
          >
            {TAB_ITEMS.map(({ id, label, icon: Icon }) => (
              <TabsTrigger
                key={id}
                value={id}
                className="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="flex-1 overflow-y-auto p-4">
            <TabsContent value="toc" className="m-0 mt-0">
              {toc.length > 0 ? (
                <TocBranch
                  items={toc}
                  activeHref={activeTocHref}
                  onSelect={(href) => {
                    onSelectTocHref(href);
                    onOpenChange(false);
                  }}
                />
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  В этой книге нет размеченного оглавления. Используйте полосу прокрутки внизу или поиск.
                </p>
              )}
            </TabsContent>

            <TabsContent value="search" className="m-0 mt-0">
            <div className="space-y-4">
              {canSearch ? (
                <>
                  <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onSubmitSearch();
                    }}
                  >
                    <Input
                      type="search"
                      value={searchQuery}
                      onChange={(event) => onSearchQueryChange(event.target.value)}
                      placeholder="Поиск по тексту книги…"
                      aria-label="Поиск по книге"
                    />
                    <Button type="submit" size="sm" disabled={isSearching || !searchQuery.trim()}>
                      Найти
                    </Button>
                  </form>

                  {searchGroups.length > 0 || isSearching ? (
                    <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                      <span className="tabular-nums">
                        {isSearching
                          ? `Ищем… найдено ${totalSearchMatches}`
                          : `Найдено совпадений: ${totalSearchMatches}`}
                      </span>
                      <button
                        type="button"
                        onClick={onClearSearch}
                        className="underline hover:text-[var(--foreground)]"
                      >
                        Очистить
                      </button>
                    </div>
                  ) : null}

                  <div className="space-y-3">
                    {searchGroups.map((group, groupIndex) => (
                      <div key={`${group.label}-${groupIndex}`} className="space-y-1.5">
                        <div className="text-xs font-semibold text-[var(--muted)]">
                          {group.label}
                        </div>
                        {group.subitems.map((item, itemIndex) => (
                          <button
                            key={`${item.cfi}-${itemIndex}`}
                            type="button"
                            onClick={() => {
                              onSelectSearchCfi(item.cfi);
                              onOpenChange(false);
                            }}
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-strong)] p-2.5 text-left text-sm leading-relaxed transition-colors hover:border-[var(--accent)]"
                          >
                            <span className="text-[var(--muted)]">{item.excerpt.pre}</span>
                            <mark className="rounded bg-[var(--accent-soft)] px-0.5 text-inherit">
                              {item.excerpt.match}
                            </mark>
                            <span className="text-[var(--muted)]">{item.excerpt.post}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  Поиск по тексту доступен для книг в форматах FB2, EPUB и MOBI.
                </p>
              )}
            </div>
            </TabsContent>

            <TabsContent value="notes" className="m-0 mt-0">
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[var(--muted)]">
                    Закладки ({savedPlaces.length})
                  </h3>
                </div>
                {savedPlaces.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    Закладок пока нет. Нажмите значок закладки в верхней панели, чтобы сохранить текущую страницу.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {savedPlaces.map((place) => {
                      const targetCfi =
                        typeof (place as ReaderSavedPlace & { cfi?: string | null }).cfi === 'string'
                          ? (place as ReaderSavedPlace & { cfi?: string | null }).cfi
                          : place.anchorId;
                      return (
                        <div
                          key={place.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-strong)] p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (targetCfi) {
                                onJumpToCfi(targetCfi);
                                onOpenChange(false);
                              }
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-sm font-medium">{place.label}</div>
                            {place.hint ? (
                              <div className="truncate text-xs text-[var(--muted)]">
                                {place.hint}
                              </div>
                            ) : null}
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Удалить закладку"
                            onClick={() => onRemoveSavedPlace(place.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-4">
                <h3 className="text-xs font-semibold text-[var(--muted)]">
                  Выделения и заметки ({notes.length})
                </h3>
                {notes.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    Выделите фрагмент текста в книге, чтобы сохранить цитату, заметку или разобрать её в Ликее.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {notes.map((note) => {
                      const cfi =
                        typeof note.locator?.cfi === 'string' ? note.locator.cfi : null;
                      const quote =
                        typeof note.locator?.quote === 'string' ? note.locator.quote : null;
                      const placeLabel =
                        typeof note.locator?.place_label === 'string'
                          ? note.locator.place_label
                          : null;
                      return (
                        <div
                          key={note.id}
                          className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-strong)] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)]">
                              {note.kind === 'highlight' ? (
                                <Highlighter className="h-3.5 w-3.5" />
                              ) : (
                                <StickyNote className="h-3.5 w-3.5" />
                              )}
                              {note.kind === 'highlight' ? 'Выделение' : 'Заметка'}
                              {placeLabel ? ` · ${placeLabel}` : ''}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label="Удалить заметку"
                              onClick={() => onDeleteNote(note.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          {quote && quote !== note.body ? (
                            <blockquote className="border-l-2 border-[var(--accent)] pl-2.5 text-xs italic text-[var(--muted)]">
                              «{quote}»
                            </blockquote>
                          ) : null}
                          <p className="m-0 text-sm leading-relaxed">{note.body}</p>
                          {cfi ? (
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToCfi(cfi);
                                onOpenChange(false);
                              }}
                              className="text-xs font-medium text-[var(--accent-strong)] hover:underline"
                            >
                              Перейти к месту
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-4">
                <Button asChild variant="secondary" size="sm" className="w-full justify-start gap-2">
                  <Link href={lyceumBookHref}>
                    <MessageSquareText className="h-4 w-4" />
                    Обсудить книгу в Ликее
                  </Link>
                </Button>
                {personalCopy?.deletion_supported ? (
                  <div className="pt-2">
                    {confirmDeleteCopy ? (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="text-[var(--danger)]"
                          disabled={isDeletingPersonalCopy}
                          onClick={onDeletePersonalCopy}
                        >
                          {isDeletingPersonalCopy ? 'Удаляем…' : 'Подтвердить удаление'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteCopy(false)}
                        >
                          Отмена
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start gap-2 text-[var(--muted)]"
                        onClick={() => setConfirmDeleteCopy(true)}
                      >
                        <BookOpen className="h-4 w-4" />
                        Удалить личную копию текста
                      </Button>
                    )}
                  </div>
                ) : null}
                {hasTtsCache && onDeleteTtsCache ? (
                  <div className="pt-1">
                    {confirmDeleteTts ? (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="text-[var(--danger)]"
                          disabled={isDeletingTtsCache}
                          onClick={() => {
                            onDeleteTtsCache();
                            setConfirmDeleteTts(false);
                          }}
                        >
                          {isDeletingTtsCache ? 'Удаляем…' : 'Подтвердить удаление аудио'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteTts(false)}
                        >
                          Отмена
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start gap-2 text-[var(--muted)]"
                        onClick={() => setConfirmDeleteTts(true)}
                      >
                        <Headphones className="h-4 w-4" />
                        Удалить аудиокэш озвучки
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            </TabsContent>

            <TabsContent value="settings" className="m-0 mt-0">
            <div className="space-y-5">
              {canChangeFlow ? (
                <SegmentedOption<ReaderFlowMode>
                  label="Режим чтения"
                  value={flowMode}
                  options={[
                    { value: 'paginated', label: 'Страницы' },
                    { value: 'scrolled', label: 'Прокрутка' },
                  ]}
                  onChange={onFlowModeChange}
                />
              ) : null}

              <SegmentedOption<ReaderTheme>
                label="Тема"
                value={preferences.theme}
                options={[
                  { value: 'light', label: 'Светлая' },
                  { value: 'sepia', label: 'Сепия' },
                  { value: 'dark', label: 'Тёмная' },
                ]}
                onChange={(theme) => onPreferencesChange({ theme })}
              />

              <SegmentedOption<ReaderFontFamily>
                label="Шрифт"
                value={preferences.font_family}
                options={[
                  { value: 'serif', label: 'С засечками' },
                  { value: 'sans', label: 'Без засечек' },
                ]}
                onChange={(font_family) => onPreferencesChange({ font_family })}
              />

              <SegmentedOption<ReaderTextScale>
                label="Размер текста"
                value={preferences.text_scale}
                options={[
                  { value: 'compact', label: 'Меньше' },
                  { value: 'default', label: 'Обычный' },
                  { value: 'relaxed', label: 'Крупнее' },
                ]}
                onChange={(text_scale) => onPreferencesChange({ text_scale })}
              />

              <SegmentedOption<ReaderLineHeight>
                label="Межстрочный интервал"
                value={preferences.line_height}
                options={[
                  { value: 'compact', label: 'Плотнее' },
                  { value: 'normal', label: 'Обычный' },
                  { value: 'relaxed', label: 'Свободнее' },
                ]}
                onChange={(line_height) => onPreferencesChange({ line_height })}
              />

              <SegmentedOption<ReaderContentWidth>
                label="Ширина колонки"
                value={preferences.content_width}
                options={[
                  { value: 'narrow', label: 'Узкая' },
                  { value: 'standard', label: 'Обычная' },
                  { value: 'wide', label: 'Широкая' },
                ]}
                onChange={(content_width) => onPreferencesChange({ content_width })}
              />
            </div>
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
