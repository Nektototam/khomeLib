'use client';

import { Suspense } from 'react';

import { ChatExperience } from '@/components/app/chat-experience';

// Legacy alias: chat is now the root route (`/`, D.1). This path stays so
// existing deep links keep working and renders the same conversational surface.
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatExperience />
    </Suspense>
  );
}
