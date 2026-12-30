import { NextResponse } from 'next/server';
import { currentWeekStartIso, listingRowsToVerifiedEvents } from '@/lib/reputation-event-feed.mjs';
import { weeklyLeaderboard } from '@/lib/reputation-teams.mjs';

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
    return NextResponse.json(
      { ok: true, weekStart, source: 'published_listings', configured: false, board: [], verifiedEvents: 0 },
      { headers },
    );
  }
  const weekEnd = new Date(Date.parse(weekStart) + 7 * 24 * 3600 * 1000).toISOString();
  const url = new URL('/rest/v1/agent_marketplace_listings', base);
  url.searchParams.set('select', 'id,creator_label,listing_status,created_at');
  url.searchParams.set('listing_status', 'eq.published');
  url.searchParams.set('created_at', `gte.${weekStart}`);
  url.searchParams.append('created_at', `lt.${weekEnd}`);
  url.searchParams.set('order', 'created_at.asc');
  url.searchParams.set('limit', '500');
  try {
    const response = await fetch(url, {
      headers: { apikey: key, Accept: 'application/json' },
      next: { revalidate: CACHE_SECONDS, tags: ['reputation-board'] },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error(`upstream ${response.status}`);
    const rows = await response.json();
    const events = listingRowsToVerifiedEvents(Array.isArray(rows) ? rows : []);
    const labels = new Map(events.map((event) => [event.piUid, event.displayLabel]));
    const board = weeklyLeaderboard(events, weekStart).map((row) => ({
      rank: row.rank,
      label: labels.get(row.piUid) ?? 'Creator',
      points: row.points,
      events: row.events,
      level: row.level,
    }));
    return NextResponse.json(
      { ok: true, weekStart, source: 'published_listings', configured: true, board, verifiedEvents: events.length },
      { headers },
    );
  } catch {
    return NextResponse.json(
      { ok: true, weekStart, source: 'published_listings', configured: true, board: [], verifiedEvents: 0, degraded: true },
      { headers },
    );
  }
}
