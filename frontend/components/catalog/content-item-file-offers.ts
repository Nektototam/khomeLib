'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { ApiError } from '@/lib/api/client';
import { getContentFileDownloadOffers, prepareContentFileExport } from '@/lib/api/content-items';
import type { ContentFileDto, DownloadOfferDto } from '@/lib/types/content-items';

type UseContentItemFileOffersParams = {
  apiBaseUrl: string;
  files: ContentFileDto[];
};

type FileOfferViewModel = {
  file: ContentFileDto;
  offers: DownloadOfferDto[];
  selectedOffer: DownloadOfferDto | null;
  selectedOfferKey: string;
  downloadUrl: string | null;
  canPrepare: boolean;
  isBusy: boolean;
  isDisabled: boolean;
  message: string;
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

export function getOfferOptionLabel(offer: DownloadOfferDto): string {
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

export function useContentItemFileOffers({
  apiBaseUrl,
  files,
}: Readonly<UseContentItemFileOffersParams>) {
  const initialOffers = useMemo(
    () => Object.fromEntries(files.map((file) => [file.id, [buildInitialOffer(file, apiBaseUrl)]])),
    [apiBaseUrl, files],
  );
  const initialSelectedOfferKeys = useMemo(
    () => Object.fromEntries(files.map((file) => [file.id, 'original'])),
    [files],
  );
  const [offersByFile, setOffersByFile] =
    useState<Record<string, DownloadOfferDto[]>>(initialOffers);
  const [selectedOfferKeys, setSelectedOfferKeys] =
    useState<Record<string, string>>(initialSelectedOfferKeys);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileMessages, setFileMessages] = useState<Record<string, string>>({});

  useEffect(() => {
    setOffersByFile(initialOffers);
    setSelectedOfferKeys(initialSelectedOfferKeys);
    setBusyFileId(null);
    setFileMessages({});
  }, [initialOffers, initialSelectedOfferKeys]);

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
            } catch (error) {
              if (cancelled) {
                return;
              }

              setFileMessages((current) => ({
                ...current,
                [file.id]:
                  error instanceof ApiError && error.status === 401
                    ? 'Войдите в аккаунт, чтобы скачивать и конвертировать файлы.'
                    : 'Не удалось обновить список совместимых форматов. Оригинал по-прежнему доступен.',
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

  const handleSelectOffer = useCallback((fileId: string, offerKey: string) => {
    setSelectedOfferKeys((current) => ({
      ...current,
      [fileId]: offerKey,
    }));
  }, []);

  const handlePrepare = useCallback(
    async (fileId: string) => {
      const offers = offersByFile[fileId] ?? [];
      const selectedOfferKey = selectedOfferKeys[fileId] ?? offers[0]?.offer_key ?? 'original';
      const selectedOffer =
        offers.find((offer) => offer.offer_key === selectedOfferKey) ?? offers[0] ?? null;

      if (!selectedOffer?.target_format || !selectedOffer.delivery_profile) {
        return;
      }

      setBusyFileId(fileId);
      setFileMessages((current) => ({ ...current, [fileId]: '' }));

      try {
        const response = await prepareContentFileExport(fileId, {
          target_format: selectedOffer.target_format,
          delivery_profile: selectedOffer.delivery_profile,
        });

        setOffersByFile((current) => ({
          ...current,
          [fileId]: updateOfferAfterPrepare(
            current[fileId] ?? [selectedOffer],
            selectedOffer.offer_key,
            response,
          ),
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
    },
    [apiBaseUrl, offersByFile, selectedOfferKeys],
  );

  const fileOfferStates = useMemo<FileOfferViewModel[]>(
    () =>
      files.map((file) => {
        const offers = offersByFile[file.id] ?? [buildInitialOffer(file, apiBaseUrl)];
        const selectedOfferKey = selectedOfferKeys[file.id] ?? offers[0]?.offer_key ?? 'original';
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

        return {
          file,
          offers,
          selectedOffer,
          selectedOfferKey,
          downloadUrl,
          canPrepare,
          isBusy: busyFileId === file.id,
          isDisabled,
          message: fileMessages[file.id] ?? '',
        };
      }),
    [apiBaseUrl, busyFileId, fileMessages, files, offersByFile, selectedOfferKeys],
  );

  return {
    fileOfferStates,
    getOfferOptionLabel,
    handlePrepare,
    handleSelectOffer,
  };
}