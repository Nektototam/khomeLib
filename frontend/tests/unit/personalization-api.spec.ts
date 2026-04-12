import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  getLyceumTrail,
  getPersonalContext,
  recordLyceumTrailEntry,
  saveLyceumTrailEntry,
  saveReaderState,
  searchPersonalFullText,
  unsaveLyceumTrailEntry,
} from '@/lib/api/personalization';

describe('personalization api client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the same-origin auth proxy for personal context in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: 'user-1',
            username: 'reader',
            is_admin: false,
            is_active: true,
            last_login_at: null,
          },
          continue_reading: [],
          recently_opened: [],
          admin_capabilities: null,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await getPersonalContext();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/auth-proxy/me/context',
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({
          Accept: 'application/json',
        }),
      }),
    );
  });

  it('uses the same-origin auth proxy for saving reader state in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          content_item_id: 'book-1',
          content_item_title: 'Roadside Picnic',
          progress_percent: 30,
          current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
          current_place_label: 'Chapter 1',
          current_place_hint: 'Раздел 1',
          has_meaningful_progress: true,
          first_opened_at: null,
          last_opened_at: null,
          completed_at: null,
          open_count: 1,
          view_preferences: {},
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await saveReaderState('book-1', {
      current_locator: { anchor_id: 'fb2-section-1', navigation_mode: 'chapters' },
      progress_percent: 30,
      view_preferences: {},
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/auth-proxy/me/content-items/book-1/reader-state',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('surfaces revoked browser sessions as auth-required errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Authentication required.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(getPersonalContext()).rejects.toMatchObject({
      name: 'AuthRequiredError',
      status: 401,
    });
  });

  it('uses the same-origin auth proxy for personal full-text search in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          query: 'quiet road',
          total: 0,
          limit: 10,
          offset: 0,
          search_scope: 'personal-full-text',
          items: [],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await searchPersonalFullText({ query: 'quiet road' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/auth-proxy/me/search/full-text',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('uses the same-origin auth proxy for Lyceum trail fetch and mutations in browser runtime', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ recent: [], saved: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'trail-1',
            mode: 'book',
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            fragment: null,
            place_label: null,
            place_hint: null,
            question: 'О чём книга?',
            answer: 'О зоне.',
            source_titles: ['Roadside Picnic'],
            source_session_id: 'session-1',
            source_message_id: 'message-1',
            created_at: '2026-04-07T10:00:00Z',
            saved_at: null,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'trail-1',
            mode: 'book',
            content_item_id: 'book-1',
            title: 'Roadside Picnic',
            fragment: null,
            place_label: null,
            place_hint: null,
            question: 'О чём книга?',
            answer: 'О зоне.',
            source_titles: ['Roadside Picnic'],
            source_session_id: 'session-1',
            source_message_id: 'message-1',
            created_at: '2026-04-07T10:00:00Z',
            saved_at: '2026-04-07T10:05:00Z',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await getLyceumTrail();
    await recordLyceumTrailEntry({
      mode: 'book',
      content_item_id: 'book-1',
      title: 'Roadside Picnic',
      question: 'О чём книга?',
      answer: 'О зоне.',
      source_titles: ['Roadside Picnic'],
      source_session_id: 'session-1',
      source_message_id: 'message-1',
    });
    await saveLyceumTrailEntry('trail-1');
    await unsaveLyceumTrailEntry('trail-1');

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/internal/auth-proxy/me/lyceum-trail',
      expect.objectContaining({
        cache: 'no-store',
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/internal/auth-proxy/me/lyceum-trail/entries',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/internal/auth-proxy/me/lyceum-trail/entries/trail-1/saved',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      '/api/internal/auth-proxy/me/lyceum-trail/entries/trail-1/saved',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
