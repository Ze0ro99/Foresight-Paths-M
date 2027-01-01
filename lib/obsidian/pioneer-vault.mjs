import { validateJsonCanvas } from "./json-canvas.mjs";

export const PIONEER_VAULT_STORAGE_KEY = "foresight-paths.pioneer-vault.v1";
export const PIONEER_VAULT_UPDATED_EVENT = "foresight-paths:pioneer-vault-updated";
export const MAX_VAULT_BYTES = 1024 * 1024;
export const MAX_VAULT_NOTES = 100;
export const MAX_NOTE_BODY_CHARS = 20000;

const NOTE_ID_PATTERN = /^[A-Za-z0-9_-]{1,48}$/;
const TAG_PATTERN = /^[\p{L}\p{N}_-]{1,32}$/u;
let memoryNotes = [];

function cleanPlainText(value, limit) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, limit);
}

function parseTimestamp(value, fallback) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return fallback;
  return new Date(value).toISOString();
}

function safeHttpUrl(value) {
  if (value === "" || value === null || value === undefined) return "";
  if (typeof value !== "string" || value.length > 2048) throw new TypeError("Source URL must be no larger than 2,048 characters.");
  let url;
  try { url = new URL(value); } catch { throw new TypeError("Source URL is invalid."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError("Source URL must use HTTP(S) without embedded credentials.");
  }
  return url.href;
}

function normalizeTags(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new TypeError("Note tags must be an array.");
  if (value.length > 12) throw new TypeError("A note may contain at most 12 tags.");
  const tags = [];
  for (const item of value) {
    if (typeof item !== "string") throw new TypeError("Every note tag must be text.");
    const tag = item.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
    if (!tag) continue;
    if (!TAG_PATTERN.test(tag)) throw new TypeError("Tags may contain letters, numbers, underscores and hyphens only.");
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

export function createLocalVaultNoteId(prefix = "note") {
  const random = globalThis.crypto?.randomUUID?.().replace(/-/g, "")
    || (Date.now().toString(36) + Math.random().toString(36).slice(2));
  return (prefix + "-" + random.slice(0, 32)).slice(0, 48);
}

export function normalizeVaultNote(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Vault note must be an object.");
  const id = cleanPlainText(input.id, 48);
  if (!NOTE_ID_PATTERN.test(id)) throw new TypeError("Vault note ID is invalid.");
  const title = cleanPlainText(input.title, 160);
  if (!title) throw new TypeError("Note title is required.");
  const body = typeof input.body === "string" ? input.body.replace(/\r\n?/g, "\n") : "";
  if (body.length > MAX_NOTE_BODY_CHARS) throw new TypeError("Note body exceeds the 20,000 character limit.");
  const sourceUrl = safeHttpUrl(input.sourceUrl ?? "");
  const now = new Date().toISOString();
  return {
    id, title, body, tags: normalizeTags(input.tags), sourceUrl,
    createdAt: parseTimestamp(input.createdAt, now),
    updatedAt: parseTimestamp(input.updatedAt, now),
  };
}

export function normalizeVaultNotes(notes) {
  if (!Array.isArray(notes)) throw new TypeError("Vault notes must be an array.");
  if (notes.length > MAX_VAULT_NOTES) throw new TypeError("PioneerVault is limited to 100 notes per local vault.");
  const normalized = notes.map(normalizeVaultNote);
  const ids = new Set();
  for (const note of normalized) {
    if (ids.has(note.id)) throw new TypeError("Vault contains a duplicate note ID.");
    ids.add(note.id);
  }
  return normalized;
}

export function serializeVaultBackup(notes) {
  const normalized = normalizeVaultNotes(notes);
  const output = JSON.stringify({
    format: "foresight-pioneervault",
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: normalized,
  }, null, 2) + "\n";
  if (new TextEncoder().encode(output).byteLength > MAX_VAULT_BYTES) throw new TypeError("PioneerVault backup exceeds the 1 MiB limit.");
  return output;
}

export function parseVaultBackup(source) {
  if (typeof source !== "string" || new TextEncoder().encode(source).byteLength > MAX_VAULT_BYTES) {
    throw new TypeError("PioneerVault backup must be text no larger than 1 MiB.");
  }
  let parsed;
  try { parsed = JSON.parse(source); } catch { throw new TypeError("PioneerVault backup is not valid JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
      || parsed.format !== "foresight-pioneervault" || parsed.version !== 1) {
    throw new TypeError("File is not a supported PioneerVault v1 backup.");
  }
  return { notes: normalizeVaultNotes(parsed.notes), exportedAt: parseTimestamp(parsed.exportedAt, "") };
}

export function parseMarkdownNote(source, fileName = "Imported note.md", id = createLocalVaultNoteId("note")) {
  if (typeof source !== "string" || new TextEncoder().encode(source).byteLength > 64 * 1024) {
    throw new TypeError("Markdown import must be no larger than 64 KiB.");
  }
  const firstHeading = source.match(/^\s*#\s+(.+)$/m)?.[1];
  const baseName = String(fileName).replace(/\.md$/i, "").replace(/[_-]+/g, " ");
  const title = cleanPlainText(firstHeading || baseName || "Imported note", 160) || "Imported note";
  const now = new Date().toISOString();
  return normalizeVaultNote({ id, title, body: source, tags: ["imported"], sourceUrl: "", createdAt: now, updatedAt: now });
}

function yamlScalar(value) {
  return JSON.stringify(String(value));
}

export function buildMarkdownNote(input) {
  const note = normalizeVaultNote(input);
  return [
    "---",
    "title: " + yamlScalar(note.title),
    "tags:",
    ...(note.tags.length ? note.tags.map((tag) => "  - " + yamlScalar(tag)) : ["  []"]),
    "source: " + yamlScalar(note.sourceUrl),
    "createdAt: " + yamlScalar(note.createdAt),
    "updatedAt: " + yamlScalar(note.updatedAt),
    "---",
    "",
    note.body,
    "",
  ].join("\n");
}

function stableId(prefix, seed) {
  let hash = 0x811c9dc5;
  for (const char of String(seed)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return prefix + "-" + (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildVaultCanvas(inputNotes) {
  const notes = normalizeVaultNotes(inputNotes);
  if (notes.length === 0) throw new TypeError("Create or import at least one note before building a knowledge graph.");
  const nodes = [];
  const edges = [];
  const titleIndex = new Map();
  const duplicateTitles = new Set();
  for (const note of notes) {
    const key = note.title.trim().toLowerCase();
    if (titleIndex.has(key)) duplicateTitles.add(key);
    else titleIndex.set(key, note);
  }
  for (const key of duplicateTitles) titleIndex.delete(key);

  notes.forEach((note, index) => {
    const x = 40 + (index % 3) * 500;
    const y = 50 + Math.floor(index / 3) * 300;
    const noteNodeId = "note-" + note.id;
    const excerpt = note.body.length > 16000 ? note.body.slice(0, 16000) + "\n\n[Excerpt truncated for Canvas safety.]" : note.body;
    const text = [
      "# " + note.title, "", excerpt, "",
      note.tags.length ? "Tags: " + note.tags.join(", ") : "Tags: none",
      note.sourceUrl ? "Source: " + note.sourceUrl : "Source: not supplied",
      "Updated: " + note.updatedAt,
    ].join("\n");
    nodes.push({ id: noteNodeId, type: "text", x, y, width: 460, height: 230, text, color: "5" });

    if (note.sourceUrl) {
      const sourceNodeId = "source-" + note.id;
      nodes.push({ id: sourceNodeId, type: "link", x, y: y + 245, width: 460, height: 70, url: note.sourceUrl, label: "Source — " + note.title.slice(0, 80) });
      edges.push({
        id: stableId("source-edge", note.id), fromNode: noteNodeId, fromSide: "bottom",
        toNode: sourceNodeId, toSide: "top", toEnd: "arrow", label: "source",
      });
    }

    const seenTargets = new Set();
    for (const match of note.body.matchAll(/\[\[([^\]]{1,180})\]\]/g)) {
      const targetName = match[1].split("|")[0].split("#")[0].trim().toLowerCase();
      const target = titleIndex.get(targetName);
      if (!target || target.id === note.id || seenTargets.has(target.id)) continue;
      seenTargets.add(target.id);
      edges.push({
        id: stableId("wiki-edge", note.id + "|" + target.id),
        fromNode: noteNodeId, fromSide: "right", toNode: "note-" + target.id,
        toSide: "left", toEnd: "arrow", label: "wikilink",
      });
    }
  });

  const canvas = { nodes, edges };
  const validation = validateJsonCanvas(canvas);
  if (!validation.valid) throw new TypeError("Generated knowledge graph failed validation: " + validation.errors.join(" "));
  return canvas;
}

export function createObservatorySnapshotNote(telemetry, timestamp = new Date().toISOString()) {
  const observedAt = parseTimestamp(timestamp, new Date().toISOString());
  // Core + regional disaster catalogues; any extra key the telemetry
  // actually carries is listed too, so a new source never vanishes from
  // snapshot notes just because this list lagged behind.
  const knownSourceKeys = ["usgs", "emsc", "nasaEonet", "nasaFirms", "gdacs", "noaa", "geonet", "ingv", "bmkg", "jma", "afad", "ga", "imo", "noa", "gdelt", "cisaKev", "who", "cneos"];
  const sources = telemetry?.sources && typeof telemetry.sources === "object" ? telemetry.sources : {};
  const statuses = telemetry?.sourceStatus && typeof telemetry.sourceStatus === "object" ? telemetry.sourceStatus : {};
  const sourceKeys = [...knownSourceKeys,
    ...[...Object.keys(sources), ...Object.keys(statuses)]
      .filter((key) => !knownSourceKeys.includes(key) && /^[a-zA-Z0-9_-]{1,40}$/.test(key))];
  const metrics = telemetry?.metrics && typeof telemetry.metrics === "object" ? telemetry.metrics : {};
  const sourceRows = sourceKeys.map((key) => {
    const count = Number(sources[key]);
    const safeCount = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
    const rawStatus = statuses[key] === "ok" ? "live" : statuses[key];
    const status = ["live", "cached", "registered", "unavailable", "unknown"].includes(rawStatus) ? rawStatus : "unknown";
    return "- " + key + ": " + safeCount + " records — " + status;
  });
  const metricLine = (key, label, digits = 3) => {
    const value = Number(metrics[key]);
    return "- " + label + ": " + (Number.isFinite(value) ? value.toFixed(digits) : "Not available");
  };
  const map = telemetry?.mapFocus && typeof telemetry.mapFocus === "object" ? telemetry.mapFocus : null;
  const mapLine = map
    ? "- " + [
        cleanPlainText(map.eventId, 100), cleanPlainText(map.region, 100),
        Number.isFinite(Number(map.lat)) ? "lat " + Number(map.lat).toFixed(4) : "",
        Number.isFinite(Number(map.lng)) ? "lng " + Number(map.lng).toFixed(4) : "",
      ].filter(Boolean).join(" · ")
    : "No map item selected in this snapshot.";
  const body = [
    "Snapshot of the public/source-attributed observatory data currently available in this browser.",
    "", "## Source coverage", ...sourceRows, "",
    "## Derived indicators",
    metricLine("phiPi", "Φπ", 4) + " rad (0–π; exploratory index)",
    metricLine("entropyHpi", "Hπ", 4) + " (normalized source entropy)",
    metricLine("rNext", "Rnext", 4) + " (heuristic index; not a calibrated probability)",
    "- Analysis records: " + (Number.isFinite(Number(metrics.analysisRecords)) ? Math.max(0, Math.floor(Number(metrics.analysisRecords))) : "Not available"),
    "", "## Selected map context", mapLine, "",
    "## Review boundaries",
    "- Source counts reflect the snapshot only and are not a claim of complete global coverage.",
    "- Exploratory indicators are not calibrated probabilities or proof of causation.",
    "- This note excludes Pi usernames, wallet addresses, balances, entitlements, session tokens and payment records.",
    "- Saving this note does not authorize agents, contracts, Pi transactions, rewards or compute settlement.",
  ].join("\n");
  return normalizeVaultNote({
    id: createLocalVaultNoteId("snapshot"),
    title: "Observatory snapshot — " + observedAt.replace(/[T:]/g, "-").slice(0, 19),
    body, tags: ["observatory", "snapshot", "evidence"], sourceUrl: "",
    createdAt: observedAt, updatedAt: observedAt,
  });
}

export function readLocalVaultNotes() {
  if (typeof window === "undefined") return memoryNotes;
  try {
    const raw = window.localStorage.getItem(PIONEER_VAULT_STORAGE_KEY);
    if (!raw) return memoryNotes;
    return parseVaultBackup(raw).notes;
  } catch {
    return memoryNotes;
  }
}

export function getLocalVaultNotesSnapshot() {
  return JSON.stringify(readLocalVaultNotes());
}

export function getServerLocalVaultNotesSnapshot() {
  return "[]";
}

export function subscribeToLocalVaultNotes(onStoreChange) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event) => {
    if (!event || event.key === null || event.key === PIONEER_VAULT_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(PIONEER_VAULT_UPDATED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(PIONEER_VAULT_UPDATED_EVENT, onStoreChange);
  };
}

export function persistLocalVaultNotes(inputNotes) {
  const notes = normalizeVaultNotes(inputNotes);
  const backup = serializeVaultBackup(notes);
  memoryNotes = notes;
  let persisted = false;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PIONEER_VAULT_STORAGE_KEY, backup);
      persisted = true;
    } catch {
      // Keep the note in tab memory; never pretend browser storage succeeded.
    }
    window.dispatchEvent(new Event(PIONEER_VAULT_UPDATED_EVENT));
  }
  return { notes, persisted };
}

export function upsertLocalVaultNote(inputNote) {
  const note = normalizeVaultNote(inputNote);
  const notes = readLocalVaultNotes();
  const index = notes.findIndex((entry) => entry.id === note.id);
  const next = index < 0 ? [note, ...notes] : notes.map((entry, entryIndex) => entryIndex === index ? note : entry);
  return { ...persistLocalVaultNotes(next), note };
}

export function removeLocalVaultNote(noteId) {
  return persistLocalVaultNotes(readLocalVaultNotes().filter((note) => note.id !== noteId));
}
