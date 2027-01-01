import { NextResponse } from 'next/server';
import {
  currentWeekStartIso,
  listingRowsToVerifiedEvents,
  selectDiversifiedListingRows,
  REPUTATION_FETCH_LIMIT,
  REPUTATION_WINDOW_CAP,
} from '@/lib/reputation-event-feed.mjs';
import { dedupeVerifiedEvents, weeklyLeaderboard } from '@/lib/reputation-teams.mjs';

/**
 * Weekly reputation board from verified events only. Today's wired source:
 * published agent-marketplace listings (public columns only, anon key, RLS
 * restricts to listing_status='published'). Bounded read + shared cache keep
 * Supabase free-tier load negligible. No events -> honest empty board.
 * Points are a display score, never Pi/PFO or a payout promise.
 */
const CACHE_SECONDS = 300;

export async function GET() {
  const weekStart = currentWeekStartIso();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  const headers = {
    'Cache-Control': `public, max-age=0, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=900`,
  };
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || key.length < 20) {
    // An unconfigured/degraded empty board is a false zero: never pin it
    // in the shared cache for every visitor (same class as the Pi
    // observatory empty-snapshot rule).
    return NextResponse.json(
      { ok: true, weekStart, source: 'published_listings', configured: false, board: [], verifiedEvents: 0 },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const weekEnd = new Date(Date.parse(weekStart) + 7 * 24 * 3600 * 1000).toISOString();
  const url = new URL('/rest/v1/agent_marketplace_listings', base);
  url.searchParams.set('select', 'id,creator_label,listing_status,created_at');
  url.searchParams.set('listing_status', 'eq.published');
  url.searchParams.set('created_at', `gte.${weekStart}`);
  url.searchParams.append('created_at', `lt.${weekEnd}`);
  // Newest first: past the cap the oldest rows fall out, never the newest.
  // count=exact discloses the true weekly total so truncation is declared.
  url.searchParams.set('order', 'created_at.desc');
  url.searchParams.set('limit', String(REPUTATION_FETCH_LIMIT));
  try {
    const response = await fetch(url, {
      headers: { apikey: key, Accept: 'application/json', Prefer: 'count=exact' },
      next: { revalidate: CACHE_SECONDS, tags: ['reputation-board'] },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error(`upstream ${response.status}`);
    const rows = await response.json();
    const fetched = Array.isArray(rows) ? rows : [];
    const rangeTotal = Number((response.headers.get('content-range') || '').split('/')[1]);
    const total = Number.isFinite(rangeTotal) && rangeTotal >= fetched.length ? rangeTotal : null;
    // Creator round-robin so one burst cannot fill the counted window.
    const countedWindow = selectDiversifiedListingRows(fetched, REPUTATION_WINDOW_CAP);
    const events = dedupeVerifiedEvents(listingRowsToVerifiedEvents(countedWindow.rows));
    const partial = countedWindow.partial || (total !== null && total > events.length);
    const labels = new Map(events.map((event) => [event.piUid, event.displayLabel]));
    const board = weeklyLeaderboard(events, weekStart).map((row) => ({
      rank: row.rank,
      label: labels.get(row.piUid) ?? 'Creator',
      points: row.points,
      events: row.events,
      level: row.level,
    }));
    return NextResponse.json(
      {
        ok: true, weekStart, source: 'published_listings', configured: true, board,
        verifiedEvents: events.length,
        // Truncation is declared, never dressed as the whole week. Event
        // time is the listing created_at (no publish-time column exists),
        // future-dated rows beyond a small skew never score.
        partial, truncated: partial,
        window: {
          cap: REPUTATION_WINDOW_CAP, fetchLimit: REPUTATION_FETCH_LIMIT,
          fetched: fetched.length, total, counted: events.length, partial,
          eventTimeBasis: 'listing_created_at',
        },
      },
      { headers },
    );
  } catch {
    return NextResponse.json(
      { ok: true, weekStart, source: 'published_listings', configured: true, board: [], verifiedEvents: 0, degraded: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
