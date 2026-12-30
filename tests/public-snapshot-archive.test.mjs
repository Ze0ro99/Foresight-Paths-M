import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS,
  MAX_PUBLIC_SNAPSHOT_FILE_BYTES,
  MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES,
  MAX_PUBLIC_SNAPSHOTS,
  buildPublicSnapshotComparisonMarkdown,
  comparePublicSnapshotRows,
  getSnapshotArchiveBudget,
  stableSerializeSnapshotRow,
  validatePublicSnapshotInput,
  validateSnapshotArchiveCapacity,
} from "../lib/public-snapshot-archive.mjs";

function file(name, size = 128) {
  return { name, size };
}

test("snapshot archive accepts only bounded public CSV, JSON and Parquet files with a label", () => {
  assert.deepEqual(
    validatePublicSnapshotInput(file("news.csv", 128), { label: "Morning news" }),
    {
      ok: true,
      format: "csv",
      size: 128,
      label: "Morning news",
      sourceAsOf: null,
    },
  );
  assert.equal(validatePublicSnapshotInput(file("hazards.json"), { label: "Hazards" }).format, undefined);
  assert.equal(validatePublicSnapshotInput(file("hazards.json"), { label: "Hazards" }).ok, true);
  assert.equal(validatePublicSnapshotInput(file("events.parquet"), { label: "Events" }).format, "parquet");
  assert.equal(
    validatePublicSnapshotInput(file("oversized.csv", MAX_PUBLIC_SNAPSHOT_FILE_BYTES + 1), { label: "Large" }).code,
    "snapshot_file_too_large",
  );
  assert.equal(validatePublicSnapshotInput(file("private.xlsx"), { label: "Private" }).code, "unsupported_format");
  assert.equal(validatePublicSnapshotInput(file("news.csv"), { label: "" }).code, "snapshot_label_invalid");
  assert.equal(validatePublicSnapshotInput(file("news.csv"), { label: "x".repeat(81) }).code, "snapshot_label_invalid");
  assert.equal(validatePublicSnapshotInput(file("news.csv"), { label: "News", sourceAsOf: "not-a-date" }).code, "snapshot_as_of_invalid");
});

test("snapshot archive keeps a small deterministic storage budget", () => {
  assert.equal(MAX_PUBLIC_SNAPSHOTS, 3);
  assert.equal(MAX_PUBLIC_SNAPSHOT_FILE_BYTES, 8 * 1024 * 1024);
  assert.equal(MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES, 24 * 1024 * 1024);

  const records = [{ sizeBytes: 1024 }, { sizeBytes: 2048 }];
  assert.deepEqual(getSnapshotArchiveBudget(records), {
    count: 2,
    totalBytes: 3072,
    remainingCount: 1,
    remainingBytes: MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES - 3072,
  });
  assert.equal(validateSnapshotArchiveCapacity(records, 4096).ok, true);
  assert.equal(validateSnapshotArchiveCapacity([...records, { sizeBytes: 1 }], 10).code, "snapshot_archive_count_limit");
  assert.equal(
    validateSnapshotArchiveCapacity([{ sizeBytes: MAX_PUBLIC_SNAPSHOT_TOTAL_BYTES - 10 }], 11).code,
    "snapshot_archive_storage_limit",
  );
});

test("snapshot row serialization is stable across object key order and typed values", () => {
  assert.equal(
    stableSerializeSnapshotRow({ source: "USGS", id: "event-1" }),
    stableSerializeSnapshotRow({ id: "event-1", source: "USGS" }),
  );
  assert.equal(stableSerializeSnapshotRow({ amount: 12n }), stableSerializeSnapshotRow({ amount: { __type: "bigint", value: "12" } }));
  assert.equal(stableSerializeSnapshotRow({ captured: new Date("2026-12-30T10:00:00.000Z") }),
    stableSerializeSnapshotRow({ captured: { __type: "date", value: "2026-12-30T10:00:00.000Z" } }));
});

test("snapshot comparison reports unchanged, added and removed rows as a multiset", () => {
  const a = { id: "a", source: "USGS" };
  const b = { id: "b", source: "NASA" };
  const c = { id: "c", source: "CISA" };
  const result = comparePublicSnapshotRows({
    olderRows: [a, a, b],
    newerRows: [a, c],
    olderColumns: ["id", "source"],
    newerColumns: ["id", "source", "severity"],
  });
  assert.equal(result.olderRowCount, 3);
  assert.equal(result.newerRowCount, 2);
  assert.equal(result.unchangedRows, 1);
  assert.equal(result.addedRows, 1);
  assert.equal(result.removedRows, 2);
  assert.deepEqual(result.addedColumns, ["severity"]);
  assert.deepEqual(result.removedColumns, []);
  assert.deepEqual(result.addedSample, [c]);
  assert.deepEqual(result.removedSample, [a, b]);
});

test("snapshot comparison ignores object key order but detects changed values", () => {
  const result = comparePublicSnapshotRows({
    olderRows: [{ id: "evt-1", title: "Old title" }],
    newerRows: [{ title: "New title", id: "evt-1" }],
  });
  assert.equal(result.unchangedRows, 0);
  assert.equal(result.addedRows, 1);
  assert.equal(result.removedRows, 1);
});

test("snapshot comparison refuses oversized row arrays before diffing", () => {
  const tooManyRows = Array.from({ length: MAX_PUBLIC_SNAPSHOT_COMPARE_ROWS + 1 }, (_, id) => ({ id }));
  assert.throws(
    () => comparePublicSnapshotRows({ olderRows: tooManyRows, newerRows: [] }),
    /SNAPSHOT_COMPARE_ROW_LIMIT/,
  );
});

test("portable snapshot comparison report preserves provenance but omits row contents", () => {
  const result = comparePublicSnapshotRows({
    olderRows: [{ id: "private-looking-public-id", title: "PUBLIC_TITLE_OLD" }],
    newerRows: [{ id: "new-2", title: "PUBLIC_TITLE_NEW" }],
  });
  const report = buildPublicSnapshotComparisonMarkdown({
    older: {
      label: "Yesterday",
      fileName: "news-old.csv",
      capturedAt: "2026-12-29T10:00:00.000Z",
      sourceAsOf: "2026-12-29T09:00:00.000Z",
      sha256: "a".repeat(64),
    },
    newer: {
      label: "Today",
      fileName: "news-new.csv",
      capturedAt: "2026-12-30T10:00:00.000Z",
      sourceAsOf: null,
      sha256: "b".repeat(64),
    },
    comparison: result,
  });
  assert.match(report, /SHA-256/);
  assert.match(report, /user-declared/);
  assert.match(report, /Yesterday/);
  assert.match(report, /Today/);
  assert.doesNotMatch(report, /PUBLIC_TITLE_OLD|PUBLIC_TITLE_NEW|private-looking-public-id/);
});
