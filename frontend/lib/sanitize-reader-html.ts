import sanitizeHtml from 'sanitize-html';

const READER_ALLOWED_TAGS = [
  'div',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'blockquote',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'ins',
  'sub',
  'sup',
  'code',
  'pre',
  'br',
  'hr',
  'span',
  'small',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'figure',
  'figcaption',
];

const READER_ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions['allowedAttributes'] = {
  '*': ['id', 'class', 'lang', 'dir', 'aria-hidden'],
};

export function sanitizeReaderHtml(html: string): string {
  if (!html) {
    return '';
  }

  return sanitizeHtml(html, {
    allowedTags: READER_ALLOWED_TAGS,
    allowedAttributes: READER_ALLOWED_ATTRIBUTES,
    disallowedTagsMode: 'discard',
  });
}
