'use client';

import { Suspense } from 'react';

import { ChatExperience } from '@/components/app/chat-experience';

// D.1: chat is the primary surface and now lives at the root route. Catalog,
// reader, and personal library are reachable as secondary navigation (top nav +
// the chat sidebar). The former search-first hub moved to `/home`.
export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <ChatExperience />
    </Suspense>
  );
}
