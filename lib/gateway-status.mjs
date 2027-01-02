/**
 * Fault-isolated gateway status reads for the protocol gateway view.
 *
 * The view previously fetched the MCP discovery gateway (/api/x402/mcp)
 * and the Pi identity gateway (/api/pi/verify) with a single
 * Promise.all plus a shared .json() Promise.all, inside one silent
 * catch. A failure of either endpoint — a network error, a non-JSON
 * error page, a stall — discarded BOTH statuses, so a healthy gateway
 * disappeared (stuck on "Reading gateway state..." / "Not configured")
 * because the other one failed. Each gateway is now read, parsed and
 * validated independently (the same allSettled pattern the service
 * status panel already uses): one gateway's failure is reported for
 * that gateway only and never clears or blocks the other's status.
 *
 * The Pi payload field is also read under its real name: /api/pi/verify
 * returns `paymentsEnabled`, while the view read `paymentEnabled`, so
 * the KPI reported "Not configured" permanently even when the live
 * gateway answered paymentsEnabled: true. Both spellings are accepted
 * so an older cached payload shape cannot flip the KPI back.
 */

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cleanText(value, maxLength = 200) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';
}

/**
 * @param {unknown} payload
 * @returns {{protocol:string,status:string,paidExecution:string,settlement:string,tools:Array<{name:string,description:string}>,note:string|null}|null}
 */
export function normalizeMcpGatewayStatus(payload) {
  if (!isRecord(payload)) return null;
  const protocol = cleanText(payload.protocol);
  const status = cleanText(payload.status, 80);
  if (!protocol || !status) return null;
  const tools = Array.isArray(payload.tools)
    ? payload.tools
      .filter((tool) => isRecord(tool) && cleanText(tool.name, 120))
      .map((tool) => ({
        name: cleanText(tool.name, 120),
        description: cleanText(tool.description, 400),
      }))
    : [];
  return {
    protocol,
    status,
    paidExecution: cleanText(payload.paidExecution, 80) || 'unknown',
    settlement: cleanText(payload.settlement, 80) || 'unknown',
    tools,
    note: cleanText(payload.note, 600) || null,
  };
}

/**
 * @param {unknown} payload
 * @returns {{service:string,status:string,identityReady:boolean,paymentsEnabled:boolean,a2uEnabled:boolean,signingEnabled:boolean,transfersEnabled:boolean,x402SettlementEnabled:boolean}|null}
 */
export function normalizePiGatewayStatus(payload) {
  if (!isRecord(payload)) return null;
  const service = cleanText(payload.service);
  const status = cleanText(payload.status, 80);
  if (!service || !status) return null;
  return {
    service,
    status,
    identityReady: payload.identityReady === true,
    // Live /api/pi/verify spelling is paymentsEnabled; paymentEnabled is
    // accepted only as a legacy alias, never the other way round.
    paymentsEnabled: payload.paymentsEnabled === true || payload.paymentEnabled === true,
    a2uEnabled: payload.a2uEnabled === true,
    signingEnabled: payload.signingEnabled === true,
    transfersEnabled: payload.transfersEnabled === true,
    x402SettlementEnabled: payload.x402SettlementEnabled === true,
  };
}

async function readGateway(fetchImpl, url, normalize) {
  const response = await fetchImpl(url, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  const payload = await response.json().catch(() => null);
  const data = response.ok ? normalize(payload) : null;
  if (!data) throw new Error('GATEWAY_STATUS_UNAVAILABLE');
  return data;
}

/**
 * Read both gateway statuses independently. Never rejects: each side
 * reports { available, data } so the caller can update the healthy
 * gateway and keep (not clear) the last known state of the failed one.
 *
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{mcp:{available:boolean,data:ReturnType<typeof normalizeMcpGatewayStatus>},pi:{available:boolean,data:ReturnType<typeof normalizePiGatewayStatus>}}>}
 */
export async function fetchGatewayStatuses(fetchImpl = fetch) {
  const [mcpResult, piResult] = await Promise.allSettled([
    readGateway(fetchImpl, '/api/x402/mcp', normalizeMcpGatewayStatus),
    readGateway(fetchImpl, '/api/pi/verify', normalizePiGatewayStatus),
  ]);
  return {
    mcp: mcpResult.status === 'fulfilled'
      ? { available: true, data: mcpResult.value }
      : { available: false, data: null },
    pi: piResult.status === 'fulfilled'
      ? { available: true, data: piResult.value }
      : { available: false, data: null },
  };
}
