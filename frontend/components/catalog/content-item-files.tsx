import type { ContentFileDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';

type ContentItemFilesProps = {
  files: ContentFileDto[];
  apiBaseUrl: string;
};

export function ContentItemFiles({ files, apiBaseUrl }: ContentItemFilesProps) {
  if (files.length === 0) {
    return (
      <section id="files" className="panel panel-content stack">
        <span className="kicker">files</span>
        <h2 className="detail-title">Файлы и загрузки</h2>
        <p className="muted">
          Для этой записи ещё нет доступных файлов для скачивания. Карточка сохранится и сможет
          показать файлы после следующего ingest/update.
        </p>
      </section>
    );
  }

  return (
    <section id="files" className="panel panel-content stack">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">files</span>
          <h2 className="detail-title">Файлы и загрузки</h2>
          <p className="card-summary section-summary-text">
            Здесь собраны все доступные файлы, связанные с материалом: основной источник,
            производные форматы и прямые download-ссылки.
          </p>
        </div>
        <div className="section-heading-meta">
          <span>{files.length} файлов</span>
          <span>скачивание напрямую из backend</span>
        </div>
      </div>

      <div className="file-list">
        {files.map((file) => {
          const downloadUrl = `${apiBaseUrl}/content-files/${file.id}/download`;
          return (
            <div key={file.id} className="file-item detail-file-item">
              <div className="file-meta">
                <strong>{file.file_name}</strong>
                <div className="meta-list">
                  {file.media_format ? <span>{file.media_format}</span> : null}
                  {file.mime_type ? <span>{file.mime_type}</span> : null}
                  {file.is_primary ? <span>основной файл</span> : null}
                  <span>{file.is_available ? 'доступен' : 'недоступен'}</span>
                </div>
              </div>
              <div className="detail-file-actions">
                {file.is_available ? (
                  <Button asChild variant="secondary">
                    <a href={downloadUrl}>Скачать</a>
                  </Button>
                ) : (
                  <span className="muted">Недоступен</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
