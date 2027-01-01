export const EDGE_CACHE_MAX_BODY_BYTES: number;
export const EDGE_CACHE_STATUS_HEADER: string;
export const EDGE_CACHE_ROUTES: Map<string, {
  params: string[];
  skipIfParam?: string;
  staleIfErrorSeconds: number;
}>;
export function parseCacheControl(header: string | null | undefined): Map<string, string | true>;
export function edgeCacheRouteFor(request: Request): {
  params: string[];
  skipIfParam?: string;
  staleIfErrorSeconds: number;
} | null;
export function edgeCacheKey(
  request: Request,
  route: { params: string[] },
): string;
export function cacheableResponseWindows(
  response: Response,
): { freshSeconds: number; swrSeconds: number } | null;
export function withEdgeCache(
  request: Request,
  originFetch: (request: Request) => Promise<Response>,
  options?: {
    cache?: {
      match(request: Request): Promise<Response | undefined>;
      put(request: Request, response: Response): Promise<void>;
    };
    waitUntil?: (promise: Promise<unknown>) => void;
    now?: () => number;
  },
): Promise<Response>;
