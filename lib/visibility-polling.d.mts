export type PollingTask = () => Promise<boolean | void> | boolean | void;

export type PollingEnv = {
  isVisible: () => boolean;
  isOnline: () => boolean;
  addWakeListener: (onWake: () => void) => () => void;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  now: () => number;
  random: () => number;
};

export type VisibilityPollerOptions = {
  task: PollingTask;
  intervalMs: number;
  runImmediately?: boolean;
  pauseWhenOffline?: boolean;
  maxBackoffMs?: number;
  jitterRatio?: number;
  env?: PollingEnv;
};

export type VisibilityPollerState = {
  started: boolean;
  stopped: boolean;
  inFlight: boolean;
  failures: number;
  pendingDue: boolean;
  lastAttemptAt: number | null;
  nextDueAt: number | null;
  hasTimer: boolean;
};

export type VisibilityPoller = {
  start: () => void;
  stop: () => void;
  trigger: (options?: { onlyIfDue?: boolean }) => boolean;
  getState: () => VisibilityPollerState;
};

export declare function defaultMaxBackoffMs(intervalMs: number): number;
export declare function pollingBackoffDelayMs(
  intervalMs: number,
  consecutiveFailures: number,
  options?: { maxBackoffMs?: number; jitterRatio?: number; random?: () => number },
): number;
export declare function browserPollingEnv(): PollingEnv;
export declare function createVisibilityPoller(
  options: VisibilityPollerOptions,
): VisibilityPoller;
