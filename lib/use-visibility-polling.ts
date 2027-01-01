'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  createVisibilityPoller,
  type PollingTask,
  type VisibilityPoller,
} from '@/lib/visibility-polling.mjs';

export type UseVisibilityPollingOptions = {
  /** Defaults to true; flipping to false stops the poller and cleans up. */
  enabled?: boolean;
  /** Defaults to true: run on mount (or on first visibility/online). */
  runImmediately?: boolean;
  /** Defaults to true. Set false only for purely local clocks/animation. */
  pauseWhenOffline?: boolean;
  maxBackoffMs?: number;
};

/**
 * Runs `task` every `intervalMs` while the tab is visible and online,
 * pausing (with no timer kept alive) while hidden/offline and catching
 * up immediately on return when due. The task signals failure by
 * returning false or throwing, which engages bounded jittered backoff.
 * The latest task closure is always used without restarting the poller.
 */
export function useVisibilityPolling(
  task: PollingTask,
  intervalMs: number,
  options: UseVisibilityPollingOptions = {},
) {
  const {
    enabled = true,
    runImmediately = true,
    pauseWhenOffline = true,
    maxBackoffMs,
  } = options;
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  }, [task]);
  const pollerRef = useRef<VisibilityPoller | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const poller = createVisibilityPoller({
      task: () => taskRef.current(),
      intervalMs,
      runImmediately,
      pauseWhenOffline,
      maxBackoffMs,
    });
    pollerRef.current = poller;
    poller.start();
    return () => {
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [enabled, intervalMs, runImmediately, pauseWhenOffline, maxBackoffMs]);

  const trigger = useCallback(
    () => pollerRef.current?.trigger() ?? false,
    [],
  );
  const refreshIfDue = useCallback(
    () => pollerRef.current?.trigger({ onlyIfDue: true }) ?? false,
    [],
  );
  return { trigger, refreshIfDue };
}
