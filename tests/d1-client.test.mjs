import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createD1Client,
  normalizeHazardEvent,
  normalizeKevItem,
  normalizeNewsItem,
  normalizeVerifiedChainRecord,
} from '../lib/db/d1-client.mjs';

const now = '2026-12-20T20:00:00.000Z';

test('news normalizer accepts trusted HTTPS sources and drops malformed or untrusted records', () => {
  const valid = normalizeNewsItem({
    sourceKey: 'gdelt-doc',
    externalId: 'gdelt:abc123',
    url: 'https://www.example.com/story',
    sourceUrl: 'https://api.gdeltproject.org/api/v2/doc/doc',
    category: 'world',
    title: 'Verified headline',
    summary: 'Short normalized summary',
    publishedAt: now,
    observedAt: now,
  }, now);
  assert.equal(valid?.url, 'https://www.example.com/story', 'publisher canonical URLs may use independent HTTPS domains');
  assert.equal(normalizeNewsItem({ ...valid, sourceUrl: 'https://evil.example/feed' }, now), null, 'feed provenance must remain allowlisted');

  const accepted = normalizeNewsItem({
    sourceKey: 'bbc-news-rss',
    externalId: 'bbc:abc123',
    url: 'https://www.bbc.co.uk/news/articles/abc123',
    sourceUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    category: 'world',
    title: 'Verified headline',
    summary: 'Short normalized summary',
    publishedAt: now,
    observedAt: now,
  }, now);
  assert.equal(accepted?.externalId, 'bbc:abc123');
  assert.equal(normalizeNewsItem({ ...accepted, url: 'http://feeds.bbci.co.uk/insecure' }, now), null);
  assert.equal(normalizeNewsItem({ ...accepted, title: '   ' }, now), null);
});

test('news source provenance is separated from publisher canonical URLs', () => {
  const accepted = normalizeNewsItem({
    sourceKey: 'gdelt-doc',
    externalId: 'gdelt:story-1',
    url: 'https://www.example.net/world/story-1',
    sourceUrl: 'https://api.gdeltproject.org/api/v2/doc/doc',
    category: 'world',
    title: 'Independent publisher article',
    publishedAt: now,
    observedAt: now,
  }, now);
  assert.equal(accepted?.url, 'https://www.example.net/world/story-1');
  assert.equal(normalizeNewsItem({ ...accepted, sourceUrl: 'https://evil.example/feed' }, now), null);
});

test('CISA KEV normalization accepts only structurally valid CVEs and catalog values', () => {
  const accepted = normalizeKevItem({
    cveId: 'CVE-2026-12345',
    vendorProject: 'Example Vendor',
    product: 'Example Product',
    vulnerabilityName: 'Remote Code Execution',
    dateAdded: now,
    shortDescription: 'Verified catalog description',
    requiredAction: 'Apply the vendor mitigation',
    knownRansomwareCampaignUse: 'Unknown',
    sourceUrl: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  }, now);
  assert.equal(accepted?.cveId, 'CVE-2026-12345');
  assert.equal(normalizeKevItem({ ...accepted, cveId: 'not-a-cve' }, now), null);
  assert.equal(normalizeKevItem({ ...accepted, sourceUrl: 'https://evil.example/cisa' }, now), null);
});

test('hazard normalizer requires trusted source verification evidence and bounded coordinates', () => {
  const event = {
    sourceKey: 'gdacs',
    externalId: 'gdacs:123',
    sourceUrl: 'https://www.gdacs.org',
    eventType: 'earthquake',
    title: 'Confirmed alert',
    severity: 'high',
    status: 'active',
    latitude: 31.9,
    longitude: 35.9,
    observedAt: now,
  };
  const evidence = {
    provider: 'gdacs',
    confirmed: true,
    externalId: 'gdacs:123',
    sourceUrl: 'https://www.gdacs.org',
    reference: 'gdacs-feed:123',
    evidenceSha256: 'f'.repeat(64),
    verifiedAt: now,
  };
  assert.equal(normalizeHazardEvent(event), null, 'a client record alone cannot declare itself verified');
  const accepted = normalizeHazardEvent(event, evidence, now);
  assert.equal(accepted?.verified, 1);
  assert.equal(accepted?.evidenceSha256, 'f'.repeat(64));
  assert.equal(normalizeHazardEvent({ ...event, latitude: 100 }, evidence, now), null);
  assert.equal(normalizeHazardEvent({ ...event, severity: 'extreme' }, evidence, now), null);
  assert.equal(normalizeHazardEvent(event, { ...evidence, sourceUrl: 'https://evil.example/feed' }, now), null);
});


test('D1 hazard writes require injected verifier and atomically persist evidence with the event', async () => {
  const batches = [];
  const db = {
    prepare(sql) {
      return { bind(...values) { return { sql, values }; } };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true }));
    },
  };
  const event = {
    sourceKey: 'gdacs',
    externalId: 'gdacs:124',
    sourceUrl: 'https://www.gdacs.org',
    eventType: 'earthquake',
    title: 'Confirmed alert',
    severity: 'high',
    status: 'active',
    observedAt: now,
  };
  const clientWithoutVerifier = createD1Client(db);
  await assert.rejects(() => clientWithoutVerifier.upsertHazardEvents([event], now), /trusted server-side hazard verifier/);
  const client = createD1Client(db, {
    verifyHazardEvent: async (candidate) => ({
      provider: candidate.sourceKey,
      confirmed: true,
      externalId: candidate.externalId,
      sourceUrl: candidate.sourceUrl,
      reference: 'gdacs-feed:124',
      evidenceSha256: 'f'.repeat(64),
      verifiedAt: now,
    }),
  });
  const result = await client.upsertHazardEvents([event], now);
  assert.deepEqual(result, { accepted: 1, rejected: 0, truncated: false });
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 3, 'source, event and verification proof share one atomic batch');
  assert.match(batches[0][2].sql, /hazard_event_verifications/);
});

test('Pi chain records require independent Mainnet Horizon evidence', () => {
  const record = {
    txid: 'a'.repeat(64),
    operationId: 'operation-123',
    ledgerSeq: 1234,
    sourceAccount: 'G' + 'A'.repeat(55),
    destinationAccount: 'G' + 'B'.repeat(55),
    amountStroops: '1000',
    feeStroops: 100,
    createdAt: now,
  };
  const evidence = {
    provider: 'pi_horizon_mainnet',
    network: 'Pi Network',
    confirmed: true,
    transactionSuccessful: true,
    txid: 'a'.repeat(64),
    ledgerSeq: 1234,
    reference: 'horizon:tx:a',
    evidenceSha256: 'e'.repeat(64),
    verifiedAt: now,
  };
  assert.equal(normalizeVerifiedChainRecord(record), null, 'a caller-supplied verified flag is insufficient');
  const accepted = normalizeVerifiedChainRecord(record, evidence);
  assert.equal(accepted?.verified, 1);
  assert.equal(accepted?.evidenceSha256, 'e'.repeat(64));
  assert.equal(normalizeVerifiedChainRecord({ ...record, amountStroops: null }, evidence), null);
  assert.equal(normalizeVerifiedChainRecord({ ...record, txid: 'b'.repeat(64) }, evidence), null);
  assert.equal(normalizeVerifiedChainRecord(record, { ...evidence, transactionSuccessful: false }), null);
});


test('D1 chain writes require an injected Mainnet Horizon verifier', async () => {
  const batches = [];
  const db = {
    prepare(sql) {
      return { bind(...values) { return { sql, values }; } };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true }));
    },
  };
  const record = {
    txid: 'c'.repeat(64),
    operationId: 'operation-125',
    ledgerSeq: 1236,
    sourceAccount: 'G' + 'A'.repeat(55),
    destinationAccount: 'G' + 'B'.repeat(55),
    amountStroops: 1000,
    feeStroops: 100,
    createdAt: now,
  };
  await assert.rejects(() => createD1Client(db).upsertVerifiedChainRecords([record]), /trusted Mainnet Horizon transaction verifier/);
  const client = createD1Client(db, {
    verifyChainRecord: async (candidate) => ({
      provider: 'pi_horizon_mainnet',
      network: 'Pi Network',
      confirmed: true,
      transactionSuccessful: true,
      txid: candidate.txid,
      ledgerSeq: candidate.ledgerSeq,
      reference: 'horizon:ledger:1236:tx:c',
      evidenceSha256: 'e'.repeat(64),
      verifiedAt: now,
    }),
  });
  const result = await client.upsertVerifiedChainRecords([record]);
  assert.deepEqual(result, { accepted: 1, rejected: 0, truncated: false });
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2, 'transaction and evidence proof share one atomic batch');
  assert.match(batches[0][1].sql, /pi_chain_record_verifications/);
});

test('D1 client uses bounded atomic batches and never sends invalid rows', async () => {
  const batches = [];
  const prepared = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = { sql, values };
          prepared.push(statement);
          return statement;
        },
      };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
  const client = createD1Client(db);
  const result = await client.upsertNewsItems([
    {
      sourceKey: 'bbc-news-rss',
      externalId: 'bbc:abc123',
      url: 'https://www.bbc.co.uk/news/articles/abc123',
      sourceUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      category: 'world',
      title: 'Verified headline',
      publishedAt: now,
    },
    { sourceKey: 'evil', externalId: null, url: 'javascript:alert(1)' },
  ], now);
  assert.deepEqual(result, { accepted: 1, rejected: 1, truncated: false });
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);
  assert.ok(prepared.every((item) => !/raw_json|metadata_json/i.test(item.sql)));
  assert.match(prepared[1].sql, /ON CONFLICT DO NOTHING/);
});

test('D1 client refuses unsafe bindings and vault access is scoped to the session uid', async () => {
  assert.throws(() => createD1Client(null), /D1 binding/);
  let boundValues = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          boundValues = values;
          return {
            run: async () => ({ success: true }),
            all: async () => ({ results: [] }),
          };
        },
      };
    },
    batch: async () => [],
  };
  const client = createD1Client(db);
  const note = { noteId: 'note-1', vaultPath: 'Research/one.md', title: 'One', bodyText: 'verified note', version: 1 };
  const { createHash } = await import('node:crypto');
  note.contentSha256 = createHash('sha256').update(note.bodyText).digest('hex');
  assert.equal((await client.saveObsidianNote('pi-user-1', note)).saved, true);
  assert.equal(boundValues[1], 'pi-user-1');
  assert.deepEqual(await client.searchObsidianNotes('pi-user-2', 'query'), []);
  assert.equal(boundValues[1], 'pi-user-2');
});
