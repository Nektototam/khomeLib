'use client';

import { useEffect, useMemo, useState } from 'react';

import { getContentFileDownloadOffers, prepareContentFileExport } from '@/lib/api/content-items';
import type { ContentFileDto, DownloadOfferDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';

type ContentItemFilesProps = {
  files: ContentFileDto[];
  apiBaseUrl: string;
};

function mapPrepareStatusToAvailabilityStatus(
  status: 'ready' | 'pending' | 'error' | 'unsupported' | 'stale',
): DownloadOfferDto['availability_status'] {
  if (status === 'stale') {
    return 'can_generate';
  }
  if (status === 'unsupported') {
    return 'unsupported';
  }
  if (status === 'pending') {
    return 'pending';
  }
  if (status === 'error') {
    return 'error';
  }
  return 'ready';
}

function getOfferOptionLabel(offer: DownloadOfferDto): string {
  if (offer.kind === 'converted' && offer.availability_status === 'can_generate') {
    return `${offer.label} — подготовить`;
  }
  if (offer.availability_status === 'unsupported') {
    return `${offer.label} — недоступно`;
  }
  return offer.label;
}

function buildApiHref(apiBaseUrl: string, url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }

  if (/^https?:\/\//i.test(url)) {
    return url;
  }

  if (url.startsWith('/api/')) {
    const apiPrefix = apiBaseUrl.replace(/^https?:\/\/[^/]+/i, '');
    if (url.startsWith(apiPrefix)) {
      return `${apiBaseUrl.slice(0, -apiPrefix.length)}${url}`;
    }
  }

  if (url.startsWith('/')) {
    return `${apiBaseUrl}${url.replace(/^\/api\/v1/, '')}`;
  }

  return `${apiBaseUrl}/${url}`;
}

function buildInitialOffer(file: ContentFileDto, apiBaseUrl: string): DownloadOfferDto {
  return {
    offer_key: 'original',
    kind: 'original',
    label: `Исходный файл (${(file.media_format ?? 'source').toUpperCase()})`,
    description: 'Скачать исходный файл без конвертации.',
    source_file_id: file.id,
    availability_status: file.is_available ? 'ready' : 'unsupported',
    unsupported_reason: file.is_available ? null : 'Скачивание появится позже.',
    download_url: file.is_available ? `${apiBaseUrl}/content-files/${file.id}/download` : null,
    mime_type: file.mime_type,
    file_name: file.file_name,
  };
}

function getPreferredOfferKey(offers: DownloadOfferDto[]): string {
  return (
    offers.find((offer) => offer.kind === 'converted' && offer.availability_status === 'ready')
      ?.offer_key ??
    offers.find(
      (offer) => offer.kind === 'converted' && offer.availability_status === 'can_generate',
    )?.offer_key ??
    offers[0]?.offer_key ??
    'original'
  );
}

function updateOfferAfterPrepare(
  offers: DownloadOfferDto[],
  selectedOfferKey: string,
  response: {
    status: 'ready' | 'pending' | 'error' | 'unsupported' | 'stale';
    message?: string | null;
    file_name?: string | null;
    mime_type?: string | null;
    download_url?: string | null;
    export_id: string;
  },
): DownloadOfferDto[] {
  return offers.map((offer) => {
    if (offer.offer_key !== selectedOfferKey) {
      return offer;
    }

    return {
      ...offer,
      availability_status: mapPrepareStatusToAvailabilityStatus(response.status),
      unsupported_reason:
        response.status === 'error' || response.status === 'unsupported'
          ? (response.message ?? offer.unsupported_reason)
          : null,
      download_url: response.download_url ?? offer.download_url,
      file_name: response.file_name ?? offer.file_name,
      mime_type: response.mime_type ?? offer.mime_type,
      artifact_id: response.export_id,
    };
  });
}

export function ContentItemFiles({ files, apiBaseUrl }: Readonly<ContentItemFilesProps>) {
  const initialOffers = useMemo(
    () => Object.fromEntries(files.map((file) => [file.id, [buildInitialOffer(file, apiBaseUrl)]])),
    [apiBaseUrl, files],
  );
  const [offersByFile, setOffersByFile] =
    useState<Record<string, DownloadOfferDto[]>>(initialOffers);
  const [selectedOfferKeys, setSelectedOfferKeys] = useState<Record<string, string>>(() =>
    Object.fromEntries(files.map((file) => [file.id, 'original'])),
  );
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileMessages, setFileMessages] = useState<Record<string, string>>({});

  useEffect(() => {
    setOffersByFile(initialOffers);
    setSelectedOfferKeys(Object.fromEntries(files.map((file) => [file.id, 'original'])));
  }, [files, initialOffers]);

  useEffect(() => {
    let cancelled = false;

    async function loadOffers() {
      await Promise.all(
        files
          .filter((file) => file.is_available)
          .map(async (file) => {
            try {
              const response = await getContentFileDownloadOffers(file.id);
              if (cancelled) {
                return;
              }

              setOffersByFile((current) => ({
                ...current,
                [file.id]: response.offers.length > 0 ? response.offers : current[file.id],
              }));
              setSelectedOfferKeys((current) => ({
                ...current,
                [file.id]: current[file.id] ?? getPreferredOfferKey(response.offers),
              }));
            } catch {
              if (cancelled) {
                return;
              }

              setFileMessages((current) => ({
                ...current,
                [file.id]:
                  'Не удалось обновить список совместимых форматов. Оригинал по-прежнему доступен.',
              }));
            }
          }),
      );
    }

    void loadOffers();

    return () => {
      cancelled = true;
    };
  }, [files]);

  async function handlePrepare(fileId: string, offer: DownloadOfferDto) {
    if (!offer.target_format || !offer.delivery_profile) {
      return;
    }

    setBusyFileId(fileId);
    setFileMessages((current) => ({ ...current, [fileId]: '' }));
    try {
      const response = await prepareContentFileExport(fileId, {
        target_format: offer.target_format,
        delivery_profile: offer.delivery_profile,
      });

      setOffersByFile((current) => ({
        ...current,
        [fileId]: updateOfferAfterPrepare(current[fileId] ?? [offer], offer.offer_key, response),
      }));
      setFileMessages((current) => ({
        ...current,
        [fileId]: response.message ?? '',
      }));

      const resolvedDownloadUrl = buildApiHref(apiBaseUrl, response.download_url);
      if (response.status === 'ready' && resolvedDownloadUrl) {
        globalThis.location.assign(resolvedDownloadUrl);
      }
    } catch (error) {
      setFileMessages((current) => ({
        ...current,
        [fileId]: error instanceof Error ? error.message : 'Не удалось подготовить export-файл.',
      }));
    } finally {
      setBusyFileId(null);
    }
  }

  if (files.length === 0) {
    return (
      <Card asChild className="stack p-6">
        <section id="files">
          <span className="kicker">файлы</span>
          <h2 className="detail-title">Файлы и загрузки</h2>
          <p className="muted">Для этой записи пока нет доступных файлов.</p>
        </section>
      </Card>
    );
  }

  return (
    <Card asChild className="stack p-6">
      <section id="files">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">файлы</span>
            <h2 className="detail-title">Файлы и загрузки</h2>
            <p className="card-summary section-summary-text">
              Здесь собраны файлы, связанные с материалом, и ссылки на скачивание там, где оно уже
              доступно.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>{files.length} файлов</span>
            <span>все файлы</span>
          </div>
        </div>

        <div className="file-list">
          {files.map((file) => {
            const offers = offersByFile[file.id] ?? [buildInitialOffer(file, apiBaseUrl)];
            const selectedOfferKey =
              selectedOfferKeys[file.id] ?? offers[0]?.offer_key ?? 'original';
            const selectedOffer =
              offers.find((offer) => offer.offer_key === selectedOfferKey) ?? offers[0] ?? null;
            const downloadUrl = buildApiHref(apiBaseUrl, selectedOffer?.download_url);
            const canPrepare =
              selectedOffer?.kind === 'converted' &&
              (selectedOffer.availability_status === 'can_generate' ||
                selectedOffer.availability_status === 'error');
            const isDisabled =
              !selectedOffer ||
              selectedOffer.availability_status === 'unsupported' ||
              selectedOffer.availability_status === 'pending';

            return (
              <div key={file.id} className="file-item detail-file-item">
                <div className="file-meta">
                  <strong>{file.file_name}</strong>
                  <div className="meta-list">
                    {file.media_format ? <span>{file.media_format}</span> : null}
                    {file.mime_type ? <span>{file.mime_type}</span> : null}
                    {file.is_primary ? <span>основной файл</span> : null}
                    <span>{file.is_available ? 'можно скачать' : 'скачивание появится позже'}</span>
                  </div>
                </div>
                <div className="detail-file-actions">
                  {file.is_available ? (
                    <div className="stack compact-gap">
                      {offers.length > 1 ? (
                        <Select
                          aria-label={`Формат загрузки для ${file.file_name}`}
                          value={selectedOfferKey}
                          onChange={(event) =>
                            setSelectedOfferKeys((current) => ({
                              ...current,
                              [file.id]: event.target.value,
                            }))
                          }
                        >
                          {offers.map((offer) => (
                            <option key={offer.offer_key} value={offer.offer_key}>
                              {getOfferOptionLabel(offer)}
                            </option>
                          ))}
                        </Select>
                      ) : null}

                      {downloadUrl && selectedOffer?.availability_status === 'ready' ? (
                        <Button asChild variant="secondary">
                          <a href={downloadUrl}>Скачать</a>
                        </Button>
                      ) : canPrepare && selectedOffer ? (
                        <Button
                          variant="secondary"
                          onClick={() => void handlePrepare(file.id, selectedOffer)}
                          disabled={busyFileId === file.id}
                        >
                          {busyFileId === file.id ? 'Подготавливаем…' : 'Подготовить и скачать'}
                        </Button>
                      ) : (
                        <Button variant="secondary" disabled={isDisabled}>
                          {selectedOffer?.availability_status === 'pending'
                            ? 'Подготовка идёт…'
                            : 'Недоступно'}
                        </Button>
                      )}

                      {selectedOffer?.description ? (
                        <span className="muted">{selectedOffer.description}</span>
                      ) : null}
                      {selectedOffer?.unsupported_reason ? (
                        <span className="muted">{selectedOffer.unsupported_reason}</span>
                      ) : null}
                      {fileMessages[file.id] ? (
                        <span className="muted">{fileMessages[file.id]}</span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="muted">Скачивание появится позже</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </Card>
  );
}
