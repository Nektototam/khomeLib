import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const {
  getContentFileDownloadOffers,
  getContentItemDetail,
  getContentItemFiles,
  getPersonalCopy,
  prepareContentFileExport,
  getCurrentSessionUser,
} = vi.hoisted(() => ({
  getContentFileDownloadOffers: vi.fn(),
  getContentItemDetail: vi.fn(),
  getContentItemFiles: vi.fn(),
  getPersonalCopy: vi.fn(),
  prepareContentFileExport: vi.fn(),
  getCurrentSessionUser: vi.fn(),
}));

vi.mock('@/lib/api/content-items', () => ({
  getContentFileDownloadOffers,
  getContentItemDetail,
  getContentItemFiles,
  prepareContentFileExport,
}));

vi.mock('@/lib/server/personalization', () => ({
  getPersonalCopy,
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser,
}));

import ContentItemPage from '@/app/items/[id]/page';

describe('content item detail smoke flow', () => {
  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
  });

  it('renders detail metadata and available download links', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue({
      id: 'user-1',
      email: 'reader@example.com',
      role: 'reader',
      display_name: 'Reader',
    });
    getPersonalCopy.mockResolvedValue({
      content_item_id: 'item-1',
      source_file_id: 'file-1',
      storage_scope: 'user-library',
      availability_status: 'ready',
      can_search_full_text: true,
      char_count: 2000,
      stored_at: '2026-04-06T00:00:00Z',
      last_accessed_at: null,
    });

    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: 'Тихая и тревожная классика научной фантастики.',
      annotation: 'Путешествия в Зону меняют человека.',
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: ['science-fiction'],
      keywords: ['zone'],
      file_size_bytes: 524288,
      page_count: 321,
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-1',
        storage_root_id: 'root-1',
        file_name: 'roadside-picnic.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: true,
      },
    ]);
    getContentFileDownloadOffers.mockResolvedValue({
      content_file_id: 'file-1',
      offers: [
        {
          offer_key: 'original',
          kind: 'original',
          label: 'Исходный файл (FB2)',
          source_file_id: 'file-1',
          availability_status: 'ready',
          download_url: '/api/v1/content-files/file-1/download',
          file_name: 'roadside-picnic.fb2',
          mime_type: 'application/x-fictionbook+xml',
        },
      ],
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    await waitFor(() => {
      expect(getContentFileDownloadOffers).toHaveBeenCalledWith('file-1');
    });

    expect(screen.getByRole('heading', { name: 'Roadside Picnic' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Кратко' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Аннотация' })).toBeInTheDocument();
    expect(
      screen.getAllByText('Тихая и тревожная классика научной фантастики.').length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('Путешествия в Зону меняют человека.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Карточка каталога описывает издание по метаданным. Полный текст — в читалке или в личном поиске, если книга уже в вашей библиотеке.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('321 стр. · 512 КБ')).toBeInTheDocument();
    expect(screen.getByText('roadside-picnic.fb2')).toBeInTheDocument();
    expect(screen.getByText('можно скачать')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Спросить о материале' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Спросить Ликея' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть книгу в Ликее' })).toHaveAttribute(
      'href',
      '/lyceum?mode=book&contentItemId=item-1&title=Roadside+Picnic',
    );
    expect(screen.queryByText('Чтение и личная библиотека')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Скачать' })).toHaveAttribute(
      'href',
      'http://127.0.0.1:8000/api/v1/content-files/file-1/download',
    );
  });

  it('shows INPX bibliographic fields on the card and hides empty placeholders', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-42',
      content_type: 'book',
      title: 'Пикник на обочине',
      search_scope: 'catalog-metadata',
      summary: null,
      annotation: null,
      description: null,
      metadata_quality: 'normalized',
      language: 'ru',
      publication_year: 1972,
      contributors: [
        {
          person_id: 'person-1',
          display_name: 'Аркадий Натанович Стругацкий',
          role: 'author',
        },
        {
          person_id: 'person-2',
          display_name: 'Борис Натанович Стругацкий',
          role: 'author',
        },
      ],
      genres: ['sf'],
      keywords: ['сталкеры'],
      series_name: 'Стругацкие',
      series_position: 1,
      identifiers: [{ scheme: 'flibusta-libid', value: '42' }],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([]);

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-42' }),
      }),
    );

    expect(screen.getByRole('heading', { name: 'Пикник на обочине' })).toBeInTheDocument();
    expect(
      screen.getByText('Аркадий Натанович Стругацкий, Борис Натанович Стругацкий'),
    ).toBeInTheDocument();
    expect(screen.getByText('Стругацкие · № 1')).toBeInTheDocument();
    expect(screen.getByText('1972')).toBeInTheDocument();
    expect(screen.getByText('Русский')).toBeInTheDocument();
    expect(screen.getByText('Научная фантастика')).toBeInTheDocument();
    expect(screen.getByText('сталкеры')).toBeInTheDocument();
    expect(screen.queryByText('Не указан')).not.toBeInTheDocument();
    expect(screen.queryByText('Не указана')).not.toBeInTheDocument();
    expect(screen.queryByText(/flibusta-libid/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Кратко' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Аннотация' })).not.toBeInTheDocument();
  });

  it('preserves catalog author filter in back and read links', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: 'Тихая и тревожная классика научной фантастики.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: [],
      keywords: [],
      file_size_bytes: null,
      page_count: null,
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([]);

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-1' }),
        searchParams: Promise.resolve({
          catalog: '/catalog?author=Arkady+Strugatsky&series=Noon&view=comfortable',
        }),
      }),
    );

    expect(screen.getByRole('link', { name: '← К каталогу' })).toHaveAttribute(
      'href',
      '/catalog?author=Arkady+Strugatsky&series=Noon&view=comfortable',
    );
    expect(screen.getByRole('link', { name: 'Читать' })).toHaveAttribute(
      'href',
      '/items/item-1/read?catalog=%2Fcatalog%3Fauthor%3DArkady%2BStrugatsky%26series%3DNoon%26view%3Dcomfortable',
    );
    expect(
      screen.queryByLabelText('Контекст возврата в каталог недоступен'),
    ).not.toBeInTheDocument();
  });

  it('explains fallback when catalog context is missing', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-1',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: 'Тихая и тревожная классика научной фантастики.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: [],
      keywords: [],
      file_size_bytes: null,
      page_count: null,
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([]);

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-1' }),
      }),
    );

    expect(screen.getByRole('link', { name: '← К каталогу' })).toHaveAttribute('href', '/catalog');
    expect(screen.getByLabelText('Контекст возврата в каталог недоступен')).toHaveAttribute(
      'title',
      'Для этой ссылки не сохранён прошлый фильтр каталога, поэтому возврат откроет общий каталог.',
    );
  });

  it('shows friendly waiting state for files without download yet', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);

    getContentItemDetail.mockResolvedValue({
      id: 'item-2',
      content_type: 'book',
      title: 'Archive Copy',
      search_scope: 'catalog-metadata',
      summary: null,
      annotation: null,
      description: null,
      metadata_quality: 'normalized',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-2',
        storage_root_id: 'root-1',
        file_name: 'archive-copy.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: false,
      },
    ]);
    getContentFileDownloadOffers.mockResolvedValue({
      content_file_id: 'file-2',
      offers: [],
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-2' }),
      }),
    );

    expect(
      screen.queryByText(
        'Книга уже есть в библиотеке. Можно открыть карточку, перейти к чтению или посмотреть файлы.',
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Archive Copy' })).toBeInTheDocument();
    expect(screen.getByText('скачивание появится позже')).toBeInTheDocument();
    expect(screen.getByText('Скачивание появится позже')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'В личной библиотеке' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Скачать' })).not.toBeInTheDocument();
  });

  it('renders compact export chooser and prepares selected converted format', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    const assignMock = vi.fn();
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        ...globalThis.location,
        assign: assignMock,
      },
    });

    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-3',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: 'Тихая и тревожная классика научной фантастики.',
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-3',
        storage_root_id: 'root-1',
        file_name: 'roadside-picnic.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: true,
      },
    ]);
    getContentFileDownloadOffers.mockResolvedValue({
      content_file_id: 'file-3',
      offers: [
        {
          offer_key: 'original',
          kind: 'original',
          label: 'Исходный файл (FB2)',
          source_file_id: 'file-3',
          availability_status: 'ready',
          download_url: '/api/v1/content-files/file-3/download',
        },
        {
          offer_key: 'epub-universal-epub',
          kind: 'converted',
          label: 'EPUB',
          description: 'Для большинства внешних читалок.',
          source_file_id: 'file-3',
          target_format: 'epub',
          delivery_profile: 'universal-epub',
          availability_status: 'can_generate',
          prepare_url: '/api/v1/content-files/file-3/exports',
        },
      ],
    });
    prepareContentFileExport.mockResolvedValue({
      export_id: 'export-1',
      content_file_id: 'file-3',
      target_format: 'epub',
      delivery_profile: 'universal-epub',
      status: 'ready',
      message: 'Export готов к скачиванию.',
      file_name: 'roadside-picnic.epub',
      mime_type: 'application/epub+zip',
      download_url: '/api/v1/content-file-exports/export-1/download',
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-3' }),
      }),
    );

    await waitFor(() => {
      expect(getContentFileDownloadOffers).toHaveBeenCalledWith('file-3');
    });

    fireEvent.change(
      screen.getByRole('combobox', { name: /Формат загрузки для roadside-picnic.fb2/i }),
      {
        target: { value: 'epub-universal-epub' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Подготовить и скачать' }));

    await waitFor(() => {
      expect(prepareContentFileExport).toHaveBeenCalledWith('file-3', {
        target_format: 'epub',
        delivery_profile: 'universal-epub',
      });
    });
    expect(assignMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/v1/content-file-exports/export-1/download',
    );
    expect(screen.getAllByText('Export готов к скачиванию.').length).toBeGreaterThan(0);
  });

  it('shows compact unsupported messaging for unavailable converted formats', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-4',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: null,
      annotation: null,
      description: null,
      metadata_quality: 'normalized',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-4',
        storage_root_id: 'root-1',
        file_name: 'roadside-picnic.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: true,
      },
    ]);
    getContentFileDownloadOffers.mockResolvedValue({
      content_file_id: 'file-4',
      offers: [
        {
          offer_key: 'original',
          kind: 'original',
          label: 'Исходный файл (FB2)',
          source_file_id: 'file-4',
          availability_status: 'ready',
          download_url: '/api/v1/content-files/file-4/download',
        },
        {
          offer_key: 'azw3-kindle-usb',
          kind: 'converted',
          label: 'AZW3',
          description: 'Для прямой загрузки на Kindle.',
          source_file_id: 'file-4',
          target_format: 'azw3',
          delivery_profile: 'kindle-usb',
          availability_status: 'unsupported',
          unsupported_reason: 'Локальный конвертер ebook-convert сейчас недоступен.',
        },
      ],
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-4' }),
      }),
    );

    await waitFor(() => {
      expect(getContentFileDownloadOffers).toHaveBeenCalledWith('file-4');
    });

    fireEvent.change(
      screen.getByRole('combobox', { name: /Формат загрузки для roadside-picnic.fb2/i }),
      {
        target: { value: 'azw3-kindle-usb' },
      },
    );

    expect(screen.getByRole('button', { name: 'Недоступно' })).toBeDisabled();
    expect(
      screen.getByText('Локальный конвертер ebook-convert сейчас недоступен.'),
    ).toBeInTheDocument();
  });

  it('reuses ready converted offers without showing a prepare step', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
    getCurrentSessionUser.mockResolvedValue(null);
    getPersonalCopy.mockResolvedValue(null);
    getContentItemDetail.mockResolvedValue({
      id: 'item-5',
      content_type: 'book',
      title: 'Roadside Picnic',
      search_scope: 'catalog-metadata',
      summary: null,
      annotation: null,
      description: null,
      metadata_quality: 'verified',
      contributors: [],
      genres: [],
      keywords: [],
      book_details: null,
      document_details: null,
      files: [],
    });
    getContentItemFiles.mockResolvedValue([
      {
        id: 'file-5',
        storage_root_id: 'root-1',
        file_name: 'roadside-picnic.fb2',
        media_format: 'fb2',
        mime_type: 'application/x-fictionbook+xml',
        is_primary: true,
        is_available: true,
      },
    ]);
    getContentFileDownloadOffers.mockResolvedValue({
      content_file_id: 'file-5',
      offers: [
        {
          offer_key: 'original',
          kind: 'original',
          label: 'Исходный файл (FB2)',
          source_file_id: 'file-5',
          availability_status: 'ready',
          download_url: '/api/v1/content-files/file-5/download',
        },
        {
          offer_key: 'epub-universal-epub',
          kind: 'converted',
          label: 'EPUB',
          description: 'Для большинства внешних читалок.',
          source_file_id: 'file-5',
          target_format: 'epub',
          delivery_profile: 'universal-epub',
          availability_status: 'ready',
          download_url: '/api/v1/content-file-exports/export-5/download',
        },
      ],
    });

    render(
      await ContentItemPage({
        params: Promise.resolve({ id: 'item-5' }),
      }),
    );

    await waitFor(() => {
      expect(getContentFileDownloadOffers).toHaveBeenCalledWith('file-5');
    });

    fireEvent.change(
      screen.getByRole('combobox', { name: /Формат загрузки для roadside-picnic.fb2/i }),
      {
        target: { value: 'epub-universal-epub' },
      },
    );

    expect(screen.getByRole('link', { name: 'Скачать' })).toHaveAttribute(
      'href',
      'http://127.0.0.1:8000/api/v1/content-file-exports/export-5/download',
    );
    expect(screen.queryByRole('button', { name: 'Подготовить и скачать' })).not.toBeInTheDocument();
  });
});
