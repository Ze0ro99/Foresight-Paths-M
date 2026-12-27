const CLIENT_ERROR_CODES = new Set([
  'PUBLIC_READ_UNKNOWN_DATASET',
  'PUBLIC_READ_INVALID_LIMIT',
  'PUBLIC_READ_INVALID_SINCE',
]);

/**
 * Preserve only the fixed client-validation errors emitted by the public
 * Worker. The response is rebuilt locally; upstream text and extra fields
 * are never forwarded to the browser.
 */
export function normalizePublicDataUpstreamClientError(status, payload, expectedDataset) {
  if (
    status !== 400 ||
    typeof expectedDataset !== 'string' ||
    expectedDataset.length < 1 ||
    expectedDataset.length > 120 ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) return null;

  const keys = Object.keys(payload);
  if (keys.some(key => !['status', 'code', 'dataset'].includes(key))) return null;
  if (payload.status !== 'unavailable') return null;
  if (typeof payload.code !== 'string' || !CLIENT_ERROR_CODES.has(payload.code)) return null;
  if (payload.dataset !== undefined && payload.dataset !== expectedDataset) return null;

  return {
    status: 400,
    body: {
      status: 'unavailable',
      code: payload.code,
      dataset: expectedDataset,
    },
  };
}
