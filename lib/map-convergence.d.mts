import type { GlobalSensedSignal } from './types';

export declare const CONVERGENCE_MAX_SIGNALS: number;
export declare const CONVERGENCE_CELL_DEGREES: number;
export declare const CONVERGENCE_WINDOW_HOURS: number;
export declare const NEARBY_RADIUS_KM: number;
export declare const SOURCE_FAMILIES: Readonly<Record<string, string>>;

export interface SignalCluster {
  id: string;
  members: GlobalSensedSignal[];
  memberIds: string[];
  count: number;
  centroidLat: number;
  centroidLng: number;
  sources: string[];
  families: string[];
  categories: string[];
  latestIso: string;
  earliestIso: string;
  spanHours: number;
  latestAgeHours: number;
  radiusKm: number;
  maxSeverityByCategory: Record<string, number>;
  representative: GlobalSensedSignal;
  placeLabel: string | null;
}

export interface AttentionComponent {
  key: string;
  value: number;
  points: number;
  maxPoints: number;
}

export interface ClusterWithAttention extends SignalCluster {
  attention: { score: number; components: AttentionComponent[]; calibrated: false };
}

export declare function signalEventTimeMs(signal: Partial<GlobalSensedSignal> | null | undefined): number | null;
export declare function isUsableSignal(signal: unknown): boolean;
export declare function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number;
export declare function safeHttpsUrl(value: unknown): string | null;
export declare function eventAgeBucket(
  signal: Partial<GlobalSensedSignal>,
  now?: number,
): { bucket: 'recent' | 'aging' | 'older' | 'unknown'; ageHours: number | null };
export declare function filterSignals(
  signals: GlobalSensedSignal[],
  options?: {
    query?: string;
    categories?: string[];
    sources?: string[];
    maxAgeHours?: number | null;
    now?: number;
  },
): GlobalSensedSignal[];
export declare function clusterSignals(
  signals: GlobalSensedSignal[],
  options?: { cellDegrees?: number; windowHours?: number; now?: number },
): SignalCluster[];
export declare function attentionIndex(cluster: SignalCluster): {
  score: number;
  components: AttentionComponent[];
  calibrated: false;
};
export declare function buildConvergence(
  signals: GlobalSensedSignal[],
  options?: { cellDegrees?: number; windowHours?: number; now?: number },
): { convergent: ClusterWithAttention[]; activityOnly: ClusterWithAttention[]; clusterCount: number };
export declare function nearbyContext(
  signal: GlobalSensedSignal,
  signals: GlobalSensedSignal[],
  options?: { radiusKm?: number; windowHours?: number },
): {
  radiusKm: number;
  windowHours: number;
  count: number;
  categories: string[];
  sources: string[];
  families: string[];
  nearest: Array<{ signal: GlobalSensedSignal; distanceKm: number; deltaHours: number }>;
} | null;
export declare function buildScenarioSeed(
  cluster: SignalCluster | null | undefined,
  locale?: string,
): {
  title: string;
  observations: string[];
  assumptions: string[];
  unknowns: string[];
  text: string;
} | null;
