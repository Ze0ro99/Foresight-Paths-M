// PioneerVault auto-sync engine.
//
// On vault open (and on manual refresh / interval while open) the workbench
// fetches the app's own public endpoints (/api/news, /api/pi/mainnet-heartbeat)
// and this module turns them into local, wikilinked Markdown notes.
//
// Honesty contract: there is NO paid AI model and no confirmed free model
// behind this. Summaries are deterministic rules only — counts, source and
// category tallies, keyword frequency and freshness — and every generated
// note says so. Fetched titles/summaries are untrusted data: they are cleaned
// to plain text, URLs are allowlisted to credential-free HTTP(S), and nothing
// fetched is ever executed or treated as an instruction.

import { MAX_VAULT_NOTES, normalizeVaultNote } from "./pioneer-vault.mjs";

export const AUTO_SYNC_NOTE_IDS = Object.freeze({
  index: "autosync-index",
  news: "autosync-news",
  disasters: "autosync-disasters",
  piNetwork: "autosync-pi-network",
});
export const AUTO_SYNC_PREF_KEY = "foresight-paths.pioneer-vault.autosync.v1";
export const AUTO_SYNC_MIN_INTERVAL_MS = 5 * 60 * 1000;
export const AUTO_SYNC_METHOD =
  "Deterministic rules (counts, tallies, keyword frequency, freshness) — no AI model, paid or free, produced this summary.";

const MAX_ITEMS_PER_NOTE = 12;
// Every current disaster-sensing source key (core + regional catalogues).
// A missing key here silently files that source's events as plain news.
const DISASTER_SOURCES = new Set([
  "usgs", "gdacs", "emsc", "nasa-eonet", "nasa_eonet", "nasa-firms", "nasa_firms",
  "noaa", "geonet", "ingv", "bmkg", "jma", "afad", "ga", "imo", "noa",
]);
const DISASTER_SOURCE_NAME = /usgs|gdacs|emsc|european-mediterranean|noaa|national weather service|geonet|ingv|bmkg|jma|japan meteorological|afad|geoscience australia|icelandic meteorological|veður|vedur|national observatory of athens|noa greece/i;
const FUTURE_SKEW_MS = 5 * 60 * 1000;
const STALE_AFTER_MS = 12 * 60 * 60 * 1000;
const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "after", "over", "into",
  "are", "was", "were", "has", "have", "will", "its", "their", "than", "more",
  "new", "says", "said", "about", "near", "amid", "per", "via", "utc", "source",
  "في", "من", "إلى", "على", "أن", "ما", "لا", "هو", "هي", "مع", "بعد", "قبل",
]);

function cleanText(value, limit) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    // Neutralise wikilink / markdown-link syntax coming from untrusted feeds so
    // a headline cannot forge vault links or embeds.
    .replace(/\[\[|\]\]|!\[|\]\(/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function safeUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function parseTime(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

export function normalizeAutoSyncArticles(newsPayload, nowMs = Date.now()) {
  const rows = Array.isArray(newsPayload?.articles) ? newsPayload.articles : [];
  const seen = new Set();
  const articles = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const title = cleanText(row.title, 300);
    if (!title) continue;
    const url = safeUrl(row.url);
    const key = (url || title).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const category = cleanText(row.category, 40).toLowerCase() || "news";
    const sourceKey = cleanText(row.sourceKey, 40).toLowerCase();
    const isDisaster = category === "disasters" || DISASTER_SOURCES.has(sourceKey)
      || DISASTER_SOURCE_NAME.test(cleanText(row.source, 120));
    articles.push({
      title,
      summary: cleanText(row.summary, 600),
      url,
      source: cleanText(row.source, 120) || "Unknown source",
      category,
      isDisaster,
      // A future-dated item beyond clock skew loses its date instead of
      // sorting first and posing as the newest (age clamped to 0).
      publishedMs: (() => {
        const ms = parseTime(row.publishedAt) ?? parseTime(row.observedAt);
        return ms !== null && Number.isFinite(nowMs) && ms > nowMs + FUTURE_SKEW_MS ? null : ms;
      })(),
    });
  }
  articles.sort((a, b) => (b.publishedMs ?? 0) - (a.publishedMs ?? 0));
  return articles;
}

export function tallyBy(items, keyOf) {
  const counts = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export function topKeywords(articles, limit = 8) {
  const counts = new Map();
  for (const article of articles) {
    const words = (article.title + " " + article.summary).toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 4 && !STOPWORDS.has(word) && !/^\d+$/.test(word));
    for (const word of new Set(words)) counts.set(word, (counts.get(word) || 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, limit);
}

function freshnessLine(articles, nowMs) {
  const newest = articles.reduce((max, a) => Math.max(max, a.publishedMs ?? 0), 0);
  if (!newest) return "Freshness: no dated items in this sync.";
  const ageMs = nowMs - newest;
  const ageMinutes = Math.max(0, Math.round(ageMs / 60000));
  const stale = ageMs > STALE_AFTER_MS ? " — stale: newest item is over 12h old" : "";
  return "Freshness: newest item " + new Date(newest).toISOString()
    + " UTC (" + ageMinutes + " min before this sync)" + stale + ".";
}

function itemLines(articles) {
  if (!articles.length) return ["- No items returned by the feed in this sync. Nothing is invented to fill the gap."];
  return articles.slice(0, MAX_ITEMS_PER_NOTE).map((article) => {
    const when = article.publishedMs ? new Date(article.publishedMs).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "undated";
    const link = article.url ? " — " + article.url : "";
    const summary = article.summary ? "\n  " + article.summary : "";
    return "- **" + article.title + "** (" + article.source + " · " + when + ")" + link + summary;
  });
}

function analysisLines(articles, nowMs) {
  const categories = tallyBy(articles, (a) => a.category).slice(0, 6);
  const sources = tallyBy(articles, (a) => a.source).slice(0, 6);
  const keywords = topKeywords(articles);
  return [
    "## Deterministic analysis",
    "- Method: " + AUTO_SYNC_METHOD,
    "- Items analysed: " + articles.length,
    "- By category: " + (categories.map((c) => c.key + " ×" + c.count).join(", ") || "none"),
    "- By source: " + (sources.map((s) => s.key + " ×" + s.count).join(", ") || "none"),
    "- Recurring terms (in ≥2 items): " + (keywords.map((k) => k.key + " ×" + k.count).join(", ") || "none"),
    "- " + freshnessLine(articles, nowMs),
  ];
}

/**
 * Build the four auto-sync notes from already-fetched public payloads.
 * `heartbeat` is the normalized shape from pi-mainnet-heartbeat.mjs (or null).
 */
export function buildAutoSyncNotes({ newsPayload = null, heartbeat = null, now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (!Number.isFinite(nowMs)) throw new TypeError("A valid sync clock is required.");
  const syncedAt = nowDate.toISOString();
  const stamp = syncedAt.slice(0, 16).replace("T", " ") + " UTC";
  const articles = normalizeAutoSyncArticles(newsPayload, nowMs);
  const disasters = articles.filter((a) => a.isDisaster);
  const news = articles.filter((a) => !a.isDisaster);
  const feedStatus = cleanText(newsPayload?.status, 40) || (newsPayload ? "unknown" : "unavailable");

  const piStatus = ["live", "stale", "unavailable"].includes(heartbeat?.status) ? heartbeat.status : "unavailable";
  const piLines = piStatus === "unavailable" || !heartbeat
    ? ["- Pi Mainnet heartbeat unavailable in this sync. No network state is guessed."]
    : [
        "- Status: " + piStatus + (heartbeat.sourceMode ? " (" + cleanText(heartbeat.sourceMode, 40) + ")" : ""),
        "- Latest ledger: " + (Number.isSafeInteger(heartbeat.ledgerSequence) ? heartbeat.ledgerSequence : "not available"),
        "- Ledger closed at: " + (parseTime(heartbeat.lastLedgerClosedAt) ? new Date(heartbeat.lastLedgerClosedAt).toISOString() + " UTC" : "not available"),
        "- Operations, last 15 min: " + (Number.isSafeInteger(heartbeat.activityCount15m) ? heartbeat.activityCount15m : "not available"),
        "- Pulse: " + (Number.isFinite(heartbeat.pulseHz) && heartbeat.pulseHz > 0
          ? heartbeat.pulseHz.toFixed(3) + " Hz measured ledger cadence"
          : "not measured yet (needs two verified ledger samples)"),
      ];

  const make = (id, title, tags, bodyLines) => normalizeVaultNote({
    id, title, tags, sourceUrl: "",
    body: [...bodyLines, "", "_Auto-synced " + stamp + " · local to this device · " + AUTO_SYNC_METHOD + "_"].join("\n"),
    createdAt: syncedAt, updatedAt: syncedAt,
  });

  return [
    make(AUTO_SYNC_NOTE_IDS.index, "Auto-sync index — " + stamp, ["autosync", "index"], [
      "PioneerVault collected the current public picture automatically when the vault opened.",
      "",
      "- [[Auto-sync news]] — " + news.length + " items (feed status: " + feedStatus + ")",
      "- [[Auto-sync disasters]] — " + disasters.length + " items",
      "- [[Auto-sync Pi Network]] — heartbeat " + piStatus,
      "",
      ...analysisLines(articles, nowMs),
      "",
      "These notes refresh in place on each sync; your own notes are never overwritten.",
    ]),
    make(AUTO_SYNC_NOTE_IDS.news, "Auto-sync news", ["autosync", "news"], [
      "Latest source-attributed headlines from the app's public news feed. Open the source link to verify.",
      "Linked from [[Auto-sync index — " + stamp + "]].",
      "",
      ...itemLines(news),
      "",
      ...analysisLines(news, nowMs),
    ]),
    make(AUTO_SYNC_NOTE_IDS.disasters, "Auto-sync disasters", ["autosync", "disasters"], [
      "Prominent disaster sensing (USGS/GDACS-class sources) from the public feed. Recorded here so events do not disappear between visits; verify at the provider record.",
      "Linked from [[Auto-sync index — " + stamp + "]].",
      "",
      ...itemLines(disasters),
      "",
      ...analysisLines(disasters, nowMs),
    ]),
    make(AUTO_SYNC_NOTE_IDS.piNetwork, "Auto-sync Pi Network", ["autosync", "pi-network"], [
      "Public Pi Mainnet heartbeat at sync time. Read-only network state; no wallet, balance or payment data.",
      "Linked from [[Auto-sync index — " + stamp + "]].",
      "",
      ...piLines,
    ]),
  ];
}

/**
 * Merge auto-sync notes into the vault: replace previous auto notes in place
 * (keeping their original createdAt), never touch user notes, and if the
 * 100-note vault cap would be exceeded, drop auto notes (index last) rather
 * than deleting anything the user wrote.
 */
export function mergeAutoSyncNotes(existingNotes, autoNotes) {
  const existing = Array.isArray(existingNotes) ? existingNotes : [];
  const autoIds = new Set(Object.values(AUTO_SYNC_NOTE_IDS));
  const userNotes = existing.filter((note) => !autoIds.has(note?.id));
  const previousAuto = new Map(existing.filter((note) => autoIds.has(note?.id)).map((note) => [note.id, note]));
  const refreshed = (Array.isArray(autoNotes) ? autoNotes : [])
    .filter((note) => autoIds.has(note?.id))
    .map((note) => {
      const previous = previousAuto.get(note.id);
      return previous ? { ...note, createdAt: previous.createdAt } : note;
    });
  // Priority when space is tight: index, Pi, disasters, news.
  const priority = [AUTO_SYNC_NOTE_IDS.index, AUTO_SYNC_NOTE_IDS.piNetwork, AUTO_SYNC_NOTE_IDS.disasters, AUTO_SYNC_NOTE_IDS.news];
  const ordered = priority.map((id) => refreshed.find((note) => note.id === id)).filter(Boolean);
  const room = Math.max(0, MAX_VAULT_NOTES - userNotes.length);
  const kept = ordered.slice(0, room);
  const droppedAutoIds = ordered.slice(room).map((note) => note.id);
  return { notes: [...kept, ...userNotes], keptAutoIds: kept.map((note) => note.id), droppedAutoIds };
}

export function shouldAutoSync(lastSyncMs, nowMs, minIntervalMs = AUTO_SYNC_MIN_INTERVAL_MS) {
  if (!Number.isFinite(nowMs)) return false;
  if (!Number.isFinite(lastSyncMs) || lastSyncMs <= 0) return true;
  // A future stored last-sync (clock moved backwards) must not block sync
  // until the clock catches up; treat it as due.
  if (lastSyncMs > nowMs + FUTURE_SKEW_MS) return true;
  return nowMs - lastSyncMs >= minIntervalMs;
}
