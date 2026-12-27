import assert from "node:assert/strict";
import test from "node:test";
import {
  handlePiObsidianD1SyncRequest,
  MAX_PI_OBSIDIAN_ENVELOPE_BYTES,
  PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES,
} from "../lib/obsidian/d1-cloud-sync.mjs";
import { encryptLocalVaultBackup } from "../lib/obsidian/local-vault-crypto.mjs";

const TEST_PASSPHRASE = "D1-local-only-test-passphrase-2026";
const validEnvelope = await encryptLocalVaultBackup([], TEST_PASSPHRASE);

class FakeD1 {
  constructor({ storedBytes = null, writeStoredBytes = null } = {}) {
    this.storedBytesOverride = storedBytes;
    this.writeStoredBytes = writeStoredBytes;
    this.record = null;
    this.sql = [];
  }

  prepare(sql) {
    const db = this;
    db.sql.push(sql);
    return {
      bind(...values) {
        return {
          async first() {
            if (sql.includes("SUM(length(CAST(envelope_json AS BLOB)))")) {
              const storedBytes = db.storedBytesOverride ?? (db.record ? new TextEncoder().encode(db.record.envelope_json).byteLength : 0);
              return { stored_bytes: storedBytes };
            }
            if (sql.includes("FROM pioneer_vault_encrypted_syncs")) {
              const [piUid] = values;
              return db.record && db.record.pi_uid === piUid ? { ...db.record } : null;
            }
            throw new Error("Unexpected D1 read statement");
          },
          async run() {
            if (sql.startsWith("INSERT INTO pioneer_vault_encrypted_syncs")) {
              if (db.record) return { meta: { changes: 0 } };
              const [piUid, revision, envelopeJson, envelopeSha256, createdAt, updatedAt] = values;
              const limit = Number(values.at(-1));
              const storedBytes = db.writeStoredBytes ?? db.storedBytesOverride ?? 0;
              const nextBytes = new TextEncoder().encode(envelopeJson).byteLength;
              if (!sql.includes("SUM(length(CAST(envelope_json AS BLOB)))") || storedBytes + nextBytes > limit) {
                return { meta: { changes: 0 } };
              }
              db.record = { pi_uid: piUid, revision, envelope_json: envelopeJson, envelope_sha256: envelopeSha256, created_at: createdAt, updated_at: updatedAt };
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("DELETE FROM pioneer_vault_encrypted_syncs")) {
              const [piUid, expectedRevision] = values;
              if (!db.record || db.record.pi_uid !== piUid || db.record.revision !== expectedRevision) {
                return { meta: { changes: 0 } };
              }
              db.record = null;
              return { meta: { changes: 1 } };
            }
            if (sql.startsWith("UPDATE pioneer_vault_encrypted_syncs")) {
              const [revision, envelopeJson, envelopeSha256, updatedAt, piUid, expectedRevision] = values;
              if (!db.record || db.record.pi_uid !== piUid || db.record.revision !== expectedRevision) {
                return { meta: { changes: 0 } };
              }
              const limit = Number(values.at(-1));
              const currentBytes = db.writeStoredBytes ?? new TextEncoder().encode(db.record.envelope_json).byteLength;
              const previousBytes = new TextEncoder().encode(db.record.envelope_json).byteLength;
              const nextBytes = new TextEncoder().encode(envelopeJson).byteLength;
              if (!sql.includes("SUM(length(CAST(envelope_json AS BLOB)))") || currentBytes - previousBytes + nextBytes > limit) {
                return { meta: { changes: 0 } };
              }
              db.record = { ...db.record, revision, envelope_json: envelopeJson, envelope_sha256: envelopeSha256, updated_at: updatedAt };
              return { meta: { changes: 1 } };
            }
            throw new Error("Unexpected D1 write statement");
          },
        };
      },
      async first() {
        if (sql.includes("SUM(length(CAST(envelope_json AS BLOB)))")) {
          const storedBytes = db.storedBytesOverride ?? (db.record ? new TextEncoder().encode(db.record.envelope_json).byteLength : 0);
          return { stored_bytes: storedBytes };
        }
        throw new Error("Unexpected unbound D1 read");
      },
    };
  }
}

function makeRequest(method, { body, token = "x".repeat(40), query = "", origin } = {}) {
  const url = "https://foresight-paths-m.kamelkadah910.workers.dev/api/obsidian/d1-sync" + query;
  const headers = new Headers({ Authorization: "Bearer " + token, Accept: "application/json" });
  if (origin) headers.set("Origin", origin);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return new Request(url, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

function enabledEnv(DB) {
  return { DB, PI_OBSIDIAN_D1_SYNC_ENABLED: "true" };
}

async function call(request, db, options = {}) {
  return handlePiObsidianD1SyncRequest(request, enabledEnv(db), {
    verifyAccessToken: options.verifyAccessToken ?? (async () => ({ user: { uid: "pi-user-123" } })),
    now: () => new Date("2026-12-27T00:00:00.000Z"),
  });
}

test("D1 cloud vault sync is disabled by default and does not authenticate or access storage", async () => {
  let verified = false;
  const db = new FakeD1();
  const response = await handlePiObsidianD1SyncRequest(
    makeRequest("GET"),
    { DB: db },
    { verifyAccessToken: async () => { verified = true; throw new Error("must not run"); } },
  );
  const payload = await response.json();
  assert.equal(response.status, 503);
  assert.equal(payload.enabled, false);
  assert.equal(verified, false);
  assert.equal(db.sql.length, 0);
});

test("unauthenticated and invalid cross-origin requests fail closed", async () => {
  const db = new FakeD1();
  const missingToken = await handlePiObsidianD1SyncRequest(
    makeRequest("GET", { token: "" }),
    enabledEnv(db),
  );
  assert.equal(missingToken.status, 401);

  const wrongOrigin = await call(
    makeRequest("GET", { origin: "https://attacker.example" }),
    db,
  );
  assert.equal(wrongOrigin.status, 403);
});

test("GET is scoped to the Pi UID and returns metadata without ciphertext by default", async () => {
  const db = new FakeD1();
  const response = await call(makeRequest("GET"), db);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.enabled, true);
  assert.equal(payload.hasCloudCopy, false);
  assert.equal(payload.revision, 0);
  assert.equal(Object.hasOwn(payload, "envelope"), false);
});

test("PUT stores only an authenticated encrypted envelope and GET returns it on explicit download", async () => {
  const db = new FakeD1();
  const put = await call(makeRequest("PUT", {
    body: { expectedRevision: 0, envelope: validEnvelope },
  }), db);
  const saved = await put.json();
  assert.equal(put.status, 200);
  assert.equal(saved.revision, 1);
  assert.equal(saved.encryptedBytes, new TextEncoder().encode(JSON.stringify(validEnvelope)).byteLength);
  assert.equal(db.record.pi_uid, "pi-user-123");
  assert.equal(db.record.envelope_json.includes(TEST_PASSPHRASE), false);
  assert.equal(db.record.envelope_json.includes("plaintext"), false);
  assert.equal(db.record.envelope_sha256.length, 64);

  const status = await call(makeRequest("GET"), db);
  const statusPayload = await status.json();
  assert.equal(statusPayload.hasCloudCopy, true);
  assert.equal(statusPayload.revision, 1);
  assert.equal(Object.hasOwn(statusPayload, "envelope"), false);

  const download = await call(makeRequest("GET", { query: "?includeEnvelope=1" }), db);
  const downloaded = await download.json();
  assert.deepEqual(downloaded.envelope, validEnvelope);
  assert.equal(downloaded.revision, 1);
});

test("compare-and-swap rejects stale devices and preserves the latest encrypted copy", async () => {
  const db = new FakeD1();
  await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);
  const newerEnvelope = await encryptLocalVaultBackup([], "different D1 local backup passphrase");
  const update = await call(makeRequest("PUT", { body: { expectedRevision: 1, envelope: newerEnvelope } }), db);
  const updated = await update.json();
  assert.equal(update.status, 200);
  assert.equal(updated.revision, 2);

  const stale = await call(makeRequest("PUT", { body: { expectedRevision: 1, envelope: validEnvelope } }), db);
  const conflict = await stale.json();
  assert.equal(stale.status, 409);
  assert.equal(conflict.currentRevision, 2);
  assert.equal(db.record.revision, 2);
  assert.equal(db.record.envelope_json, JSON.stringify(newerEnvelope));
});

test("malformed envelope and extra request fields are rejected before a D1 write", async () => {
  const db = new FakeD1();
  const extra = await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope, pi_uid: "attacker" } }), db);
  assert.equal(extra.status, 400);

  const malformed = await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: { invalid: true } } }), db);
  assert.equal(malformed.status, 400);
  assert.equal(db.record, null);
});

test("free D1 storage ceiling blocks the new write while preserving the old copy", async () => {
  const db = new FakeD1({ storedBytes: PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES });
  const response = await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);
  const payload = await response.json();
  assert.equal(response.status, 507);
  assert.equal(payload.code, "D1_CLOUD_STORAGE_CEILING");
  assert.equal(db.record, null);
});



test("atomic insert guard rejects a concurrent aggregate-cap increase", async () => {
  const db = new FakeD1({ writeStoredBytes: PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES });
  const response = await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);
  const payload = await response.json();
  assert.equal(response.status, 507);
  assert.equal(payload.code, "D1_CLOUD_STORAGE_CEILING");
  assert.equal(db.record, null);
  assert.ok(db.sql.some((sql) => sql.startsWith("INSERT INTO pioneer_vault_encrypted_syncs") &&
    sql.includes("SUM(length(CAST(envelope_json AS BLOB)))")));
});

test("atomic update guard preserves the previous encrypted copy when concurrent writes consume the free budget", async () => {
  const db = new FakeD1();
  await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);
  const original = { ...db.record };
  const originalBytes = new TextEncoder().encode(original.envelope_json).byteLength;
  db.writeStoredBytes = PI_OBSIDIAN_D1_STORAGE_CEILING_BYTES + originalBytes;
  const replacement = await encryptLocalVaultBackup([], "replacement encrypted backup passphrase");
  const response = await call(makeRequest("PUT", { body: { expectedRevision: 1, envelope: replacement } }), db);
  const payload = await response.json();
  assert.equal(response.status, 507);
  assert.equal(payload.code, "D1_CLOUD_STORAGE_CEILING");
  assert.deepEqual(db.record, original);
  assert.ok(db.sql.some((sql) => sql.startsWith("UPDATE pioneer_vault_encrypted_syncs") &&
    sql.includes("SUM(length(CAST(envelope_json AS BLOB)))")));
});

test("DELETE removes only the authenticated Pioneer copy at the expected revision", async () => {
  const db = new FakeD1();
  await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);

  const newerEnvelope = await encryptLocalVaultBackup([], "newer revision D1 passphrase");
  await call(makeRequest("PUT", { body: { expectedRevision: 1, envelope: newerEnvelope } }), db);

  const stale = await call(makeRequest("DELETE", { body: { expectedRevision: 1 } }), db);
  const stalePayload = await stale.json();
  assert.equal(stale.status, 409);
  assert.equal(stalePayload.currentRevision, 2);
  assert.equal(db.record.revision, 2);

  const removed = await call(makeRequest("DELETE", { body: { expectedRevision: 2 } }), db);
  const removedPayload = await removed.json();
  assert.equal(removed.status, 200);
  assert.equal(removedPayload.deleted, true);
  assert.equal(db.record, null);

  const status = await call(makeRequest("GET"), db);
  const statusPayload = await status.json();
  assert.equal(statusPayload.hasCloudCopy, false);
  assert.equal(statusPayload.revision, 0);
});

test("DELETE requires exactly one positive expectedRevision and never trusts a client UID", async () => {
  const db = new FakeD1();
  await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);

  const extra = await call(makeRequest("DELETE", { body: { expectedRevision: 1, pi_uid: "another-user" } }), db);
  assert.equal(extra.status, 400);
  assert.equal(db.record.revision, 1);

  const invalid = await call(makeRequest("DELETE", { body: { expectedRevision: 0 } }), db);
  assert.equal(invalid.status, 400);
  assert.equal(db.record.revision, 1);

  const notOwner = await handlePiObsidianD1SyncRequest(
    makeRequest("DELETE", { body: { expectedRevision: 1 } }),
    enabledEnv(db),
    {
      verifyAccessToken: async () => ({ user: { uid: "different-pi-user" } }),
    },
  );
  const notOwnerPayload = await notOwner.json();
  assert.equal(notOwner.status, 200);
  assert.equal(notOwnerPayload.deleted, false);
  assert.equal(db.record.pi_uid, "pi-user-123");
});

test("unsupported methods and expired Pi sessions do not touch the private database", async () => {
  const db = new FakeD1();
  const deleted = await call(makeRequest("POST"), db);
  assert.equal(deleted.status, 405);

  const expired = await handlePiObsidianD1SyncRequest(makeRequest("GET"), enabledEnv(db), {
    verifyAccessToken: async () => { const error = new Error("expired"); error.status = 401; throw error; },
  });
  assert.equal(expired.status, 401);
  assert.equal(db.sql.length, 0);
});

test("encrypted envelope size ceiling matches the D1 migration constraint", () => {
  assert.equal(MAX_PI_OBSIDIAN_ENVELOPE_BYTES, 1_500_000);
});


test("stored encrypted envelope integrity is checked before cloud download", async () => {
  const db = new FakeD1();
  await call(makeRequest("PUT", { body: { expectedRevision: 0, envelope: validEnvelope } }), db);
  const tamperedEnvelope = JSON.parse(db.record.envelope_json);
  const firstStringKey = Object.keys(tamperedEnvelope).find((key) =>
    typeof tamperedEnvelope[key] === "string" && tamperedEnvelope[key].length > 5
  );
  assert.ok(firstStringKey);
  tamperedEnvelope[firstStringKey] = (tamperedEnvelope[firstStringKey][0] === "A" ? "B" : "A") + tamperedEnvelope[firstStringKey].slice(1);
  db.record.envelope_json = JSON.stringify(tamperedEnvelope);
  const response = await call(makeRequest("GET", { query: "?includeEnvelope=1" }), db);
  const payload = await response.json();
  assert.equal(response.status, 503);
  assert.match(payload.error, /integrity validation/i);
});
