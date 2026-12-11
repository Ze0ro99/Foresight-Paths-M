#!/usr/bin/env bash
set -euo pipefail
# READ-ONLY: no Worker deploy, config, secret, payment, or data mutations.
ACCOUNT_ID="$CLOUDFLARE_ACCOUNT_ID"
API_TOKEN="$CLOUDFLARE_API_TOKEN"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
API="https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID"
warn() { echo "::warning::Cloudflare read-only diagnostics: $1"; }
if [[ -z "$ACCOUNT_ID" || -z "$API_TOKEN" ]]; then
  warn "Cloudflare credentials unavailable to this PR workflow; no values are assumed."
  exit 0
fi
api_get() {
  local path="$1" output="$2" code
  code="$(curl --silent --show-error --max-time 60 --location --output "$output" --write-out '%{http_code}' --header "Authorization: Bearer $API_TOKEN" --header "Accept: application/json" "$API/$path" || true)"
  if [[ "$code" != "200" ]]; then warn "GET $path returned HTTP $code; check read-only token scopes."; return 1; fi
  jq -e '.success == true' "$output" >/dev/null || { warn "GET $path returned unsuccessful Cloudflare API response."; return 1; }
}
echo "## Cloudflare Cron and Worker content diagnostics (read-only)"
echo "- Primary version: 779ba7e4-ae73-4871-9224-0296dd5d99e2"
echo "- Observation start: 2026-12-11T11:25:00Z"
for worker in foresight-paths-m foresight-paths-mainnet-backup; do
  schedules="$TMP/$worker-schedules.json"
  if api_get "workers/scripts/$worker/schedules" "$schedules"; then
    echo "Schedules for $worker:"
    jq -c '.result.schedules // [] | map({cron,created_on,modified_on})' "$schedules"
  fi
done
deployments="$TMP/primary-deployments.json"
if api_get "workers/scripts/foresight-paths-m/deployments" "$deployments"; then
  echo "Current primary deployment at 100%:"
  jq -r '[.result.deployments[0].versions[]? | select(.percentage == 100) | .version_id] | if length == 0 then "not reported" else .[] end' "$deployments"
fi
FROM_MS="$(date -u -d '2026-12-11T11:25:00Z' +%s000)"
TO_MS="$(date -u +%s000)"
jq -n --argjson from "$FROM_MS" --argjson to "$TO_MS" '
{
  queryId: "foresight-mainnet-cron-v24-readonly",
  timeframe: {from: $from, to: $to},
  view: "events",
  limit: 2000,
  ignoreSeries: true,
  dry: true,
  parameters: {
    datasets: ["cloudflare-workers"],
    filterCombination: "and",
    filters: [
      {key: "$workers.scriptName", operation: "eq", type: "string", value: "foresight-paths-m"},
      {key: "$workers.eventType", operation: "eq", type: "string", value: "scheduled"}
    ]
  }
}' > "$TMP/cron-query.json"
code="$(curl --silent --show-error --max-time 60 --output "$TMP/cron-events.json" --write-out '%{http_code}' --request POST "$API/workers/observability/telemetry/query" --header "Authorization: Bearer $API_TOKEN" --header "Accept: application/json" --header "Content-Type: application/json" --data-binary @"$TMP/cron-query.json" || true)"
if [[ "$code" != "200" ]]; then
  warn "Observability query returned HTTP $code; check Workers Observability Read."
elif jq -e '.errors and (.errors | length > 0)' "$TMP/cron-events.json" >/dev/null; then
  error_text="$(jq -r '[.errors[].message // "Observability query error"] | join("; ")' "$TMP/cron-events.json" | cut -c1-240)"
  warn "Observability query failed: $error_text"
else
  events="$(jq -c '.result.events.events // .result.events // []' "$TMP/cron-events.json")"
  total="$(jq 'length' <<< "$events")"
  version_events="$(jq --arg version "779ba7e4-ae73-4871-9224-0296dd5d99e2" '[.[] | select((.["$workers"].scriptVersion.id // "") == $version)]' <<< "$events")"
  version_count="$(jq 'length' <<< "$version_events")"
  echo "Scheduled log events returned: $total; matching v24: $version_count"
  if [[ "$version_count" -gt 0 ]]; then
    jq -r '.[:50][] | . as $e | ($e["$workers"] // {}) as $w | ($e["$metadata"] // {}) as $m | [($e.timestamp // "-"),($w.eventType // "-"),($w.scriptVersion.id // "-"),($w.outcome // "-"),(($m.message // "-")|tostring|gsub("[\\r\\n\\t]";" ")|.[0:280])] | @tsv' <<< "$version_events"
  else
    echo "No matching v24 scheduled log event was returned; absence alone does not prove the trigger did not fire."
  fi
fi
for worker in foresight-paths-m foresight-paths-mainnet-backup; do
  body="$TMP/$worker-content.bin"
  headers="$TMP/$worker-content.headers"
  code="$(curl --silent --show-error --max-time 90 --location --dump-header "$headers" --output "$body" --write-out '%{http_code}' --header "Authorization: Bearer $API_TOKEN" --header "Accept: */*" "$API/workers/scripts/$worker/content/v2" || true)"
  if [[ "$code" != "200" ]]; then warn "GET content/v2 for $worker returned HTTP $code."; continue; fi
  echo "Content API response for $worker: HTTP 200, $(wc -c < "$body") bytes"
  node - "$body" "$headers" <<'NODE'
const fs = require("node:fs");
const crypto = require("node:crypto");
const [bodyPath, headerPath] = process.argv.slice(2);
const body = fs.readFileSync(bodyPath);
const headers = fs.readFileSync(headerPath, "utf8");
const contentType = (headers.match(/^content-type:\s*([^\r\n]+)/im) || [])[1] || "unknown";
const boundary = (contentType.match(/boundary="?([^";]+)"?/i) || [])[1];
console.log("  content-type:", contentType);
if (!boundary) {
  console.log(JSON.stringify({part:"single-response",bytes:body.length,sha256:crypto.createHash("sha256").update(body).digest("hex")}));
} else {
  const marker = Buffer.from("--" + boundary), separator = Buffer.from("\r\n\r\n");
  let cursor = 0, index = 0;
  while ((cursor = body.indexOf(marker, cursor)) !== -1) {
    cursor += marker.length;
    if (body.subarray(cursor,cursor+2).toString() === "--") break;
    if (body.subarray(cursor,cursor+2).toString() === "\r\n") cursor += 2;
    const headerEnd = body.indexOf(separator,cursor);
    if (headerEnd < 0) break;
    const next = body.indexOf(marker,headerEnd+separator.length);
    if (next < 0) break;
    let end = next;
    if (body.subarray(end-2,end).toString() === "\r\n") end -= 2;
    const part = body.subarray(headerEnd+separator.length,end);
    const partHeaders = body.subarray(cursor,headerEnd).toString("latin1");
    const fileName = (partHeaders.match(/filename="?([^";\r\n]+)"?/i) || [])[1] || ("part-"+index);
    const type = (partHeaders.match(/content-type:\s*([^\r\n]+)/i) || [])[1] || "unknown";
    console.log(JSON.stringify({part:fileName.slice(-100),contentType:type,bytes:part.length,sha256:crypto.createHash("sha256").update(part).digest("hex")}));
    index++; cursor = next;
  }
  console.log("  multipart-parts:",index);
}
NODE
done
echo "Wrangler v24 dry-run baseline: 10,357.55 KiB uncompressed; 2,131.92 KiB gzip; 371 ms startup."
