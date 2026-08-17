'use client';

import Markdown from 'react-markdown';

type ChatMarkdownProps = {
  children: string;
};

export function ChatMarkdown({ children }: ChatMarkdownProps) {
  return (
    <div className="companion-markdown">
      <Markdown skipHtml>{children}</Markdown>
    </div>
  );
}
