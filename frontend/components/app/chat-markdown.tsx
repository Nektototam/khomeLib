'use client';

import type { Components } from 'react-markdown';
import Markdown from 'react-markdown';

type ChatMarkdownProps = {
  children: string;
};

const MARKDOWN_COMPONENTS: Components = {
  img: () => null,
  a: ({ href, children, ...props }) => {
    const safeHref =
      typeof href === 'string' &&
      (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('/'))
        ? href
        : undefined;

    if (!safeHref) {
      return <span>{children}</span>;
    }

    return (
      <a href={safeHref} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    );
  },
};

export function ChatMarkdown({ children }: ChatMarkdownProps) {
  return (
    <div className="companion-markdown">
      <Markdown skipHtml components={MARKDOWN_COMPONENTS}>
        {children}
      </Markdown>
    </div>
  );
}
