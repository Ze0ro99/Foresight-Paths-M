'use client';

import { createPiSupabaseBrowserClient } from '@/lib/supabase/pi-client';
import { createObservatoryEventGate } from './realtime-event.mjs';

export type ObservatoryRealtimeStatus = 'disabled' | 'connecting' | 'subscribed' | 'fallback';
export type ObservatoryDataset = 'news' | 'hazards' | 'pi-chain-operations';
export type ObservatoryBroadcastEvent = {
  eventId: string;
  sourceId: string;
  eventType: 'observatory.dataset.changed';
  dataset: ObservatoryDataset;
  observedAt: string;
  sourceTimestamp: string | null;
  ingestedAt: string;
  sequence: string;
  changedCount: number;
  maxLedgerSequence: string | null;
};
type Listener = { onEvent: (event: ObservatoryBroadcastEvent) => void; onStatus?: (status: ObservatoryRealtimeStatus) => void };
type PiClient = ReturnType<typeof createPiSupabaseBrowserClient>;
type PiChannel = ReturnType<PiClient['channel']>;

const TOPIC = 'observatory:aggregate:mainnet';
const EVENT = 'observatory.dataset.changed';
const REALTIME_ENABLED = process.env.NEXT_PUBLIC_OBSERVATORY_REALTIME_ENABLED === 'true';
const eventGate = createObservatoryEventGate();
const listeners = new Set<Listener>();
let client: PiClient | null = null;
let channel: PiChannel | null = null;
let retryTimer: number | null = null;
let retryAttempt = 0;
let generation = 0;
let authRefreshTimer: number | null = null;
let visibilityListenerInstalled = false;
let status: ObservatoryRealtimeStatus = REALTIME_ENABLED ? 'fallback' : 'disabled';

function notifyStatus(next: ObservatoryRealtimeStatus) {
  status = next;
  for (const listener of listeners) {
    try { listener.onStatus?.(next); } catch { /* isolate subscribers */ }
  }
}

function clearRetry() {
  if (retryTimer !== null && typeof window !== 'undefined') window.clearTimeout(retryTimer);
  retryTimer = null;
}

function removeActiveChannel() {
  if (authRefreshTimer !== null && typeof window !== 'undefined') window.clearTimeout(authRefreshTimer);
  authRefreshTimer = null;
  const previous = channel;
  const currentClient = client;
  channel = null;
  generation += 1;
  if (previous && currentClient) {
    void currentClient.removeChannel(previous).catch(() => undefined);
  }
}

function scheduleReconnect() {
  if (!REALTIME_ENABLED || listeners.size === 0 || retryTimer !== null || document.visibilityState === 'hidden') return;
  const exponential = Math.min(30_000, 1_000 * (2 ** Math.min(retryAttempt, 5)));
  const delay = Math.round(exponential * (0.75 + Math.random() * 0.5));
  retryAttempt += 1;
  notifyStatus('fallback');
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    removeActiveChannel();
    connectPrivateChannel();
  }, delay);
}

function scheduleTokenRefresh(currentGeneration: number) {
  if (authRefreshTimer !== null) window.clearTimeout(authRefreshTimer);
  // The Pi OIDC token lasts five minutes. Refresh with a 25-second margin.
  authRefreshTimer = window.setTimeout(() => {
    authRefreshTimer = null;
    const activeClient = client;
    if (!activeClient || generation !== currentGeneration || !channel) return;
    void activeClient.realtime.setAuth().then(() => {
      if (generation === currentGeneration && channel) scheduleTokenRefresh(currentGeneration);
    }).catch(() => {
      scheduleReconnect();
    });
  }, 275_000);
}
function connectPrivateChannel() {
  if (!REALTIME_ENABLED || listeners.size === 0 || channel || retryTimer !== null || document.visibilityState === 'hidden') return;
  notifyStatus('connecting');
  try {
    client = client ?? createPiSupabaseBrowserClient();
    const nextChannel = client.channel(TOPIC, { config: { private: true } });
    channel = nextChannel;
    const currentGeneration = ++generation;
    nextChannel
      .on('broadcast', { event: EVENT }, (message) => {
        if (generation !== currentGeneration || channel !== nextChannel) return;
        const event = eventGate.accept((message as { payload?: unknown }).payload);
        if (!event) return;
        for (const listener of listeners) {
          try { listener.onEvent(event as ObservatoryBroadcastEvent); } catch { /* isolate subscribers */ }
        }
      })
      .subscribe((nextStatus) => {
        if (generation !== currentGeneration || channel !== nextChannel) return;
        if (nextStatus === 'SUBSCRIBED') {
          retryAttempt = 0;
          notifyStatus('subscribed');
          scheduleTokenRefresh(currentGeneration);
        } else if (nextStatus === 'CHANNEL_ERROR' || nextStatus === 'TIMED_OUT' || nextStatus === 'CLOSED') {
          scheduleReconnect();
        }
      });
  } catch {
    removeActiveChannel();
    scheduleReconnect();
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    clearRetry();
    removeActiveChannel();
    if (listeners.size > 0) notifyStatus('fallback');
    return;
  }
  connectPrivateChannel();
}

export function isObservatoryRealtimeConfigured() {
  return REALTIME_ENABLED;
}

/**
 * One private Mainnet Broadcast subscription is shared by every mounted view.
 * If the opt-in flag or Pi identity bridge is unavailable, callers keep their
 * existing bounded polling path and receive no synthetic events.
 */
export function subscribeToObservatoryRealtime(
  onEvent: (event: ObservatoryBroadcastEvent) => void,
  onStatus?: (status: ObservatoryRealtimeStatus) => void,
) {
  if (typeof window === 'undefined' || !REALTIME_ENABLED) {
    onStatus?.('disabled');
    return () => undefined;
  }
  const listener = { onEvent, onStatus };
  listeners.add(listener);
  onStatus?.(status);
  if (!visibilityListenerInstalled) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    visibilityListenerInstalled = true;
  }
  connectPrivateChannel();

  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearRetry();
    removeActiveChannel();
    if (visibilityListenerInstalled) {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      visibilityListenerInstalled = false;
    }
    notifyStatus('disabled');
  };
}
