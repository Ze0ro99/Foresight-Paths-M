import { exchangePiAccessToken } from "../pi-appstudio-auth.mjs";
import { readBoundedJsonObject } from "../bounded-json.mjs";
import { validateLocalVaultEncryptedBackup } from "./local-vault-crypto.mjs";

export const PI_OBSIDIAN_D1_SYNC_FLAG = "PI_OBSIDIAN_D1_SYNC_ENABLED";
export const MAX_PI_OBSIDIAN_ENVELOPE_BYTES = 1_500_000;
export const MAX_PI_OBSIDIAN_SYNC_REQUEST_BYTES = 1_550_000;
// Reserve at most 100 MiB of the 500 MiB Free D1 database for encrypted vault copies.
export const PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES = 100 * 1024 * 1024;
const MAX_REVISION = 1_000_000;

function response(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
      "Vary": "Authorization",
      ...extraHeaders,
    },
  });
}

function validRevision(value) {
  return Number.isSafeInteger(value) && value >= 0 && value < MAX_REVISION;
}

function readBearerToken(request) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S{20,8192})$/i.exec(header);
  return match?.[1] ?? "";
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getEncryptedBackupBytes(db) {
  const row = await db.prepare(
    "SELECT COALESCE(SUM(length(CAST(envelope_json AS BLOB))),0) AS stored_bytes FROM pioneer_vault_encrypted_syncs"
  ).first();
  const bytes = Number(row?.stored_bytes ?? 0);
  if (!Number.isSafeInteger(bytes) || bytes < 0) {
    throw new Error("D1_VAULT_STORAGE_METRICS_UNAVAILABLE");
  }
  return bytes;
}

async function getOwnedRecord(db, piUid) {
  return await db.prepare(
    "SELECT revision,envelope_json,envelope_sha256,created_at,updated_at FROM pioneer_vault_encrypted_syncs WHERE pi_uid = ? LIMIT 1"
  ).bind(piUid).first();
}

function normalizeStoredEnvelope(row) {
  if (!row || typeof row.envelope_json !== "string" ||
      new TextEncoder().encode(row.envelope_json).byteLength > MAX_PI_OBSIDIAN_ENVELOPE_BYTES) {
    throw new Error("D1_VAULT_ENVELOPE_INVALID");
  }
  let raw;
  try { raw = JSON.parse(row.envelope_json); } catch {
    throw new Error("D1_VAULT_ENVELOPE_INVALID");
  }
  let envelope;
  try { envelope = validateLocalVaultEncryptedBackup(raw); } catch {
    throw new Error("D1_VAULT_ENVELOPE_INVALID");
  }
  const serialized = JSON.stringify(envelope);
  if (new TextEncoder().encode(serialized).byteLength > MAX_PI_OBSIDIAN_ENVELOPE_BYTES) {
    throw new Error("D1_VAULT_ENVELOPE_INVALID");
  }
  return { envelope, serialized };
}

export async function handlePiObsidianD1SyncRequest(request, env, {
  verifyAccessToken = exchangePiAccessToken,
  now = () => new Date(),
} = {}) {
  if (env?.[PI_OBSIDIAN_D1_SYNC_FLAG] !== "true") {
    return response({ ok: false, enabled: false, status: "disabled", code: "PI_OBSIDIAN_D1_SYNC_DISABLED" }, 503);
  }
  if (!["GET", "PUT", "DELETE"].includes(request.method)) {
    return response({ ok: false, error: "Method not allowed." }, 405, { Allow: "GET, PUT, DELETE" });
  }

  // The Vercel same-origin API proxy forwards the HttpOnly Pi session token
  // server-to-server. Direct browser CORS access is intentionally not enabled.
  const origin = request.headers.get("origin");
  if (origin && origin !== "https://foresight-paths-mainnet.vercel.app") {
    return response({ ok: false, error: "Origin is not allowed." }, 403);
  }

  const token = readBearerToken(request);
  if (!token) return response({ ok: false, error: "A verified Pi session is required." }, 401);

  let identity;
  try {
    identity = await verifyAccessToken(token);
  } catch (error) {
    const status = Number(error?.status);
    return response(
      { ok: false, error: status === 401 || status === 403 ? "The Pi session is invalid or expired." : "Pi identity verification is unavailable." },
      status === 401 || status === 403 ? 401 : 502,
    );
  }
  const piUid = identity?.user?.uid;
  if (typeof piUid !== "string" || piUid.trim().length < 3 || piUid.length > 160) {
    return response({ ok: false, error: "Pi identity is invalid." }, 401);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== "function") {
    return response({ ok: false, error: "Private D1 storage is unavailable." }, 503);
  }

  try {
    const current = await getOwnedRecord(db, piUid.trim());
    if (request.method === "DELETE") {
      const parsed = await readBoundedJsonObject(request, 1024);
      if (!parsed.ok) return response({ ok: false, error: parsed.error }, parsed.status);
      const keys = Object.keys(parsed.value);
      if (keys.length !== 1 || keys[0] !== "expectedRevision") {
        return response({ ok: false, error: "The expected cloud revision is required." }, 400);
      }
      const expectedRevision = parsed.value.expectedRevision;
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision >= MAX_REVISION) {
        return response({ ok: false, error: "The expected cloud revision is invalid." }, 400);
      }
      if (!current) {
        return response({ ok: true, deleted: false, hasCloudCopy: false, revision: 0 });
      }
      const currentRevision = Number(current.revision);
      if (!Number.isSafeInteger(currentRevision) || currentRevision < 1) {
        throw new Error("D1_VAULT_METADATA_INVALID");
      }
      if (currentRevision !== expectedRevision) {
        return response({
          ok: false,
          error: "The cloud copy changed on another device. Refresh its status before deleting.",
          conflict: true,
          currentRevision,
        }, 409);
      }
      const deletion = await db.prepare(
        "DELETE FROM pioneer_vault_encrypted_syncs WHERE pi_uid = ? AND revision = ?"
      ).bind(piUid.trim(), expectedRevision).run();
      const changes = Number(deletion?.meta?.changes ?? deletion?.changes ?? 0);
      if (changes !== 1) {
        const latest = await getOwnedRecord(db, piUid.trim());
        const latestRevision = Number(latest?.revision ?? 0);
        return response({
          ok: false,
          error: "The cloud copy changed on another device. Refresh its status before deleting.",
          conflict: true,
          currentRevision: Number.isSafeInteger(latestRevision) && latestRevision > 0 ? latestRevision : 0,
        }, 409);
      }
      return response({ ok: true, deleted: true, hasCloudCopy: false, revision: 0 });
    }

    if (request.method === "GET") {
      if (!current) {
        return response({ ok: true, enabled: true, hasCloudCopy: false, revision: 0, updatedAt: null });
      }
      const revision = Number(current.revision);
      const updatedAt = typeof current.updated_at === "string" && Number.isFinite(Date.parse(current.updated_at))
        ? new Date(current.updated_at).toISOString()
        : null;
      if (!Number.isSafeInteger(revision) || revision < 1 || !updatedAt) {
        throw new Error("D1_VAULT_METADATA_INVALID");
      }
      const result = {
        ok: true,
        enabled: true,
        hasCloudCopy: true,
        revision,
        updatedAt,
        envelopeSha256: typeof current.envelope_sha256 === "string" ? current.envelope_sha256 : null,
      };
      if (new URL(request.url).searchParams.get("includeEnvelope") === "1") {
        const { envelope, serialized } = normalizeStoredEnvelope(current);
        const digest = await sha256Hex(serialized);
        if (digest !== current.envelope_sha256) throw new Error("D1_VAULT_HASH_MISMATCH");
        result.envelope = envelope;
      }
      return response(result);
    }

    const parsed = await readBoundedJsonObject(request, MAX_PI_OBSIDIAN_SYNC_REQUEST_BYTES);
    if (!parsed.ok) return response({ ok: false, error: parsed.error }, parsed.status);
    const keys = Object.keys(parsed.value).sort();
    if (keys.length !== 2 || keys[0] !== "envelope" || keys[1] !== "expectedRevision") {
      return response({ ok: false, error: "Only an encrypted envelope and expected revision are accepted." }, 400);
    }
    const expectedRevision = parsed.value.expectedRevision;
    if (!validRevision(expectedRevision)) {
      return response({ ok: false, error: "The expected cloud revision is invalid." }, 400);
    }
    let envelope;
    try { envelope = validateLocalVaultEncryptedBackup(parsed.value.envelope); } catch {
      return response({ ok: false, error: "The encrypted PioneerVault envelope is invalid." }, 400);
    }
    const serialized = JSON.stringify(envelope);
    const envelopeBytes = new TextEncoder().encode(serialized).byteLength;
    if (envelopeBytes > MAX_PI_OBSIDIAN_ENVELOPE_BYTES) {
      return response({ ok: false, error: "This encrypted copy is too large for the free D1 cloud slot. Use the local encrypted export for larger vaults." }, 413);
    }
    if ((current ? Number(current.revision) : 0) !== expectedRevision) {
      return response({
        ok: false,
        error: "The cloud copy changed on another device. Check the revision before uploading again.",
        conflict: true,
        currentRevision: Number(current?.revision ?? 0),
      }, 409);
    }

    const storedEnvelopeBytes = await getEncryptedBackupBytes(db);
    const previousEnvelopeBytes = current?.envelope_json
      ? new TextEncoder().encode(current.envelope_json).byteLength
      : 0;
    if (storedEnvelopeBytes - previousEnvelopeBytes + envelopeBytes > PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES) {
      return response({
        ok: false,
        error: "The private D1 free-storage safety ceiling has been reached. Your existing cloud copy is unchanged; keep using the local encrypted backup.",
        code: "D1_CLOUD_STORAGE_CEILING",
      }, 507);
    }

    const timestamp = now().toISOString();
    const digest = await sha256Hex(serialized);
    let writeResult;
    let nextRevision;
    if (!current) {
      nextRevision = 1;
      writeResult = await db.prepare(
        "INSERT INTO pioneer_vault_encrypted_syncs (pi_uid,revision,envelope_json,envelope_sha256,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(length(CAST(envelope_json AS BLOB))),0) FROM pioneer_vault_encrypted_syncs) + length(CAST(? AS BLOB)) <= ? ON CONFLICT(pi_uid) DO NOTHING"
      ).bind(
        piUid.trim(), nextRevision, serialized, digest, timestamp, timestamp,
        serialized, PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES,
      ).run();
    } else {
      nextRevision = expectedRevision + 1;
      writeResult = await db.prepare(
        "UPDATE pioneer_vault_encrypted_syncs SET revision=?,envelope_json=?,envelope_sha256=?,updated_at=? WHERE pi_uid=? AND revision=? AND (SELECT COALESCE(SUM(length(CAST(envelope_json AS BLOB))),0) FROM pioneer_vault_encrypted_syncs WHERE pi_uid <> ?) + length(CAST(? AS BLOB)) <= ?"
      ).bind(
        nextRevision, serialized, digest, timestamp, piUid.trim(), expectedRevision,
        piUid.trim(), serialized, PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES,
      ).run();
    }
    const changed = Number(writeResult?.meta?.changes ?? writeResult?.changes ?? 0);
    if (changed !== 1) {
      const latest = await getOwnedRecord(db, piUid.trim());
      const latestRevision = Number(latest?.revision ?? 0);
      if (latestRevision === expectedRevision) {
        // The revision is still current, so the conditional write was rejected by
        // the final in-statement aggregate storage guard rather than a stale device.
        return response({
          ok: false,
          error: "The private D1 free-storage safety ceiling has been reached. Your existing cloud copy is unchanged; keep using the local encrypted backup.",
          code: "D1_CLOUD_STORAGE_CEILING",
        }, 507);
      }
      return response({
        ok: false,
        error: "The cloud copy changed on another device. Refresh its revision before uploading again.",
        conflict: true,
        currentRevision: latestRevision,
      }, 409);
    }

    return response({
      ok: true,
      enabled: true,
      hasCloudCopy: true,
      revision: nextRevision,
      updatedAt: timestamp,
      envelopeSha256: digest,
      encryptedBytes: envelopeBytes,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "D1_VAULT_STORAGE_METRICS_UNAVAILABLE") {
      return response({ ok: false, error: "D1 storage health could not be verified. The encrypted cloud copy was not changed." }, 503);
    }
    if (code === "D1_VAULT_HASH_MISMATCH" || code === "D1_VAULT_ENVELOPE_INVALID" || code === "D1_VAULT_METADATA_INVALID") {
      return response({ ok: false, error: "The stored encrypted cloud copy failed integrity validation. Local data was not changed." }, 503);
    }
    return response({ ok: false, error: "The encrypted cloud copy is temporarily unavailable. Your local vault is unchanged." }, 503);
  }
}
