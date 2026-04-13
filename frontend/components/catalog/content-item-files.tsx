'use client';

import type { ContentFileDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';

import { getOfferOptionLabel, useContentItemFileOffers } from './content-item-file-offers';

type ContentItemFilesProps = {
  files: ContentFileDto[];
  apiBaseUrl: string;
};

export function ContentItemFiles({ files, apiBaseUrl }: Readonly<ContentItemFilesProps>) {
  const { fileOfferStates, handlePrepare, handleSelectOffer } = useContentItemFileOffers({
    apiBaseUrl,
    files,
  });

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
          {fileOfferStates.map(
            ({
              canPrepare,
              downloadUrl,
              file,
              isBusy,
              isDisabled,
              message,
              offers,
              selectedOffer,
              selectedOfferKey,
            }) => {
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
                          onChange={(event) => handleSelectOffer(file.id, event.target.value)}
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
                          onClick={() => void handlePrepare(file.id)}
                          disabled={isBusy}
                        >
                          {isBusy ? 'Подготавливаем…' : 'Подготовить и скачать'}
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
                      {message ? <span className="muted">{message}</span> : null}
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
