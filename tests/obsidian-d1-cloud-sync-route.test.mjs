import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../app/api/obsidian/d1-sync/route.ts", import.meta.url), "utf8");
const worker = await readFile(new URL("../cloudflare-worker.ts", import.meta.url), "utf8");
const helper = await readFile(new URL("../lib/obsidian/d1-cloud-sync.mjs", import.meta.url), "utf8");
const mainConfig = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
const backupConfig = await readFile(new URL("../wrangler.mainnet-backup.jsonc", import.meta.url), "utf8");
const migration = await readFile(new URL("../d1/migrations/0007_pioneer_vault_encrypted_d1_sync.sql", import.meta.url), "utf8");

test("Vercel proxy requires same-origin mutation and a server-verified Pi session", () => {
  assert.match(route, /getPiRequestIdentity\(request\)/);
  assert.match(route, /hasSameOrigin\(request, method !== "GET"\)/);
  assert.match(route, /identityRecord\?\.accessToken/);
  assert.match(route, /identityRecord\?\.sessionToken/);
  assert.match(route, /Authorization: "Bearer " \+ piAccessToken/);
  assert.match(route, /Origin: new URL\(request\.url\)\.origin/);
  assert.match(route, /export async function PUT\(request: Request\)/);
  assert.match(route, /export async function DELETE\(request: Request\)/);
  assert.match(route, /method !== "GET"/);
  assert.match(route, /expectedRevision/);
  assert.doesNotMatch(route, /backupPassphrase|passphrase\s*:/i);
});

test("Worker owns the D1 route and derives the owner from official Pi verification", () => {
  assert.match(worker, /url\.pathname === "\/api\/obsidian\/d1-sync"/);
  assert.match(worker, /handlePiObsidianD1SyncRequest/);
  assert.match(helper, /exchangePiAccessToken/);
  assert.match(helper, /identity\?\.user\?\.uid/);
  assert.doesNotMatch(helper, /parsed\.value\.pi_uid|parsed\.value\.userId/);
});

test("encrypted cloud copy is enabled only on Mainnet after the additive D1 migration", () => {
  const mainnetVars = mainConfig.split('"previews":')[0];
  const testnetVars = mainConfig.slice(mainConfig.indexOf('"previews":'));
  assert.match(mainnetVars, /"PI_OBSIDIAN_D1_SYNC_ENABLED": "true"/);
  assert.match(testnetVars, /"PI_OBSIDIAN_D1_SYNC_ENABLED": "false"/);
  assert.match(backupConfig, /"PI_OBSIDIAN_D1_SYNC_ENABLED": "true"/);
  for (const flag of ["PI_PAYMENT_INTENT_LEDGER_READY", "PI_ENTITLEMENT_LEDGER_ENABLED", "PI_MAINNET_PAYMENTS_APPROVED", "PI_NEW_SALES_OWNER_APPROVED"]) {
    assert.match(mainnetVars, new RegExp('"'+flag+'": "true"'));
    assert.match(backupConfig, new RegExp('"'+flag+'": "true"'));
  }
  for (const flag of ["PI_PAYMENTS_ENABLED", "PI_LINK_INSPECTION_PAYMENTS_ENABLED", "PI_D1_SERVICE_LEDGER_ENABLED", "PI_SERVICE_FIVE_USE_PROMOTION_ENABLED"]) {
    assert.match(mainnetVars, new RegExp('"'+flag+'": "false"'));
    assert.match(backupConfig, new RegExp('"'+flag+'": "false"'));
  }
  assert.match(mainnetVars, /"PI_SUBSCRIPTIONS_MAINTENANCE": "false"/);
  assert.match(backupConfig, /"PI_SUBSCRIPTIONS_MAINTENANCE": "false"/);
  assert.doesNotMatch(mainnetVars, /"PI_MAINNET_PAYMENTS_ENABLED"/);
  assert.doesNotMatch(backupConfig, /"PI_MAINNET_PAYMENTS_ENABLED"/);
});

test("the encrypted cloud slot is not indexed into the plaintext vault FTS table", () => {
  assert.match(migration, /pioneer_vault_encrypted_syncs/);
  const executableSql = migration.replace(/^--.*$/gm, "");
  assert.doesNotMatch(executableSql, /CREATE TRIGGER|user_obsidian_notes|obsidian_vault_fts/i);
});


test("Vercel proxy permits only revision-scoped same-origin DELETE and forwards no owner UID", () => {
  assert.match(route, /return proxy\(request, "DELETE"\)/);
  assert.match(route, /keys.length !== 1 \|\| keys\[0\] !== "expectedRevision"/);
  assert.match(route, /Number.isSafeInteger\(revision\).*Number\(revision\) < 1/s);
  assert.match(helper, /request.method === "DELETE"/);
  assert.match(helper, /DELETE FROM pioneer_vault_encrypted_syncs WHERE pi_uid = \? AND revision = \?/);
  assert.match(helper, /currentRevision !== expectedRevision/);
  assert.doesNotMatch(route, /parsed\.value\.pi_uid|parsed\.value\.owner_pi_uid/);
});
