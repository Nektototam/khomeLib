import type { ReaderDescriptor } from '@/lib/types/reader';

import { splitPlainText } from './reader-state';

type ReaderContentPresentation = {
  hasRenderableHtml: boolean;
  hasRenderableText: boolean;
  plainTextParagraphs: string[];
};

export function buildReaderContentPresentation(
  descriptor: Readonly<ReaderDescriptor>,
): ReaderContentPresentation {
  const plainTextParagraphs = splitPlainText(descriptor.content?.text ?? '');

  return {
    hasRenderableHtml:
      descriptor.content?.mime_type === 'text/html' && Boolean(descriptor.content?.html),
    hasRenderableText:
      descriptor.content?.mime_type === 'text/plain' && plainTextParagraphs.length > 0,
    plainTextParagraphs,
  };
}
