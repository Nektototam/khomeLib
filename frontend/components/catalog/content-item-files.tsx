import type { ContentFileDto } from '@/lib/types/content-items';

type ContentItemFilesProps = {
  files: ContentFileDto[];
  apiBaseUrl: string;
};

export function ContentItemFiles({ files, apiBaseUrl }: ContentItemFilesProps) {
  if (files.length === 0) {
    return (
      <section className="panel panel-content stack">
        <span className="kicker">files</span>
        <h2>Связанные файлы</h2>
        <p className="muted">Для этой записи ещё нет доступных файлов для скачивания.</p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack">
      <span className="kicker">files</span>
      <h2>Связанные файлы</h2>
      <div className="file-list">
        {files.map((file) => {
          const downloadUrl = `${apiBaseUrl}/content-files/${file.id}/download`;
          return (
            <div key={file.id} className="file-item">
              <div className="file-meta">
                <strong>{file.file_name}</strong>
                <div className="meta-list">
                  {file.media_format ? <span>{file.media_format}</span> : null}
                  {file.mime_type ? <span>{file.mime_type}</span> : null}
                  {file.is_primary ? <span>primary</span> : null}
                  <span>{file.is_available ? 'available' : 'unavailable'}</span>
                </div>
              </div>
              {file.is_available ? (
                <a className="link-button secondary" href={downloadUrl}>
                  Скачать
                </a>
              ) : (
                <span className="muted">Недоступен</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
