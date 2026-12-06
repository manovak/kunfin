import { test } from "node:test";
import assert from "node:assert/strict";
import { backupFiles, checkBackup, isStoredFilePath, parseBackupData, pointPeopleAt, upgradeBackupTypes } from "./restore.ts";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

test("parseBackupData takes a backup's data.json and refuses anything else", () => {
  const data = { createdAt: "2026-10-23T10:00:00Z", tables: { property: [{ id: id(1) }], reminder: [] } };
  assert.deepEqual(parseBackupData(JSON.stringify(data)), data);
  assert.equal(parseBackupData("not json"), null);
  assert.equal(parseBackupData(JSON.stringify({ tables: {} })), null); // no createdAt
  assert.equal(parseBackupData(JSON.stringify({ createdAt: "x", tables: { secrets: [] } })), null); // unknown table
  assert.equal(parseBackupData(JSON.stringify({ createdAt: "x", tables: { property: [1] } })), null); // not rows
});

test("pointPeopleAt credits everything to the owner restoring it and leaves the members out", () => {
  const me = id(9);
  const tables = pointPeopleAt(
    {
      member: [{ user_id: id(1) }],
      reminder: [{ id: id(2), created_by: id(1), done_by: null }, { id: id(3), created_by: id(4), done_by: id(4) }],
      document: [{ id: id(5), uploaded_by: id(4) }],
      property: [{ id: id(6), street: "Ilica 1" }],
    },
    me,
  );
  assert.equal(tables.member, undefined);
  assert.deepEqual(tables.reminder, [{ id: id(2), created_by: me, done_by: null }, { id: id(3), created_by: me, done_by: me }]);
  assert.deepEqual(tables.document, [{ id: id(5), uploaded_by: me }]);
  assert.deepEqual(tables.property, [{ id: id(6), street: "Ilica 1" }]);
});

test("upgradeBackupTypes maps land by land_kind", () => {
  const kinds = ["building", "agricultural", "forest", "other", null];
  const property = [...kinds.map((land_kind, i) => ({ id: id(i), type: "land", land_kind })), { id: id(9), type: "apartment", land_kind: null }];
  const tables = { property, reminder: [{ id: id(10) }] };
  const upgraded = upgradeBackupTypes(tables);
  assert.deepEqual(
    upgraded.property?.map((row) => row.type),
    ["building_plot", "agricultural_plot", "forest", "agricultural_plot", "agricultural_plot", "apartment"],
  );
  assert.equal(upgraded.property?.[0].land_kind, "building"); // the key stays: restore_backup skips it (no column)
  assert.equal(upgraded.reminder, tables.reminder);
  assert.equal(property[0].type, "land"); // the backup read is left as it was
});

test("backupFiles lists every file the rows name once, and only paths the app makes pass", () => {
  const doc = `${id(1)}/${id(2)}.pdf`;
  const photo = `property-photos/${id(1)}/${id(3)}.jpg`;
  const logo = `organization/${id(4)}.png`;
  const files = backupFiles({ document: [{ path: doc }, { path: doc }], property: [{ photo_path: photo }, { photo_path: null }], organization: [{ logo_path: logo }] });
  assert.deepEqual(files, [doc, photo, logo]);
  assert.equal(files.every(isStoredFilePath), true);
  assert.equal(isStoredFilePath(`${id(1)}/../${id(2)}.pdf`), false);
  assert.equal(isStoredFilePath(`other/${id(2)}.exe`), false);
});


test("checkBackup counts what a backup holds and the named files its ZIP lacks", () => {
  const doc = `${id(1)}/${id(2)}.pdf`;
  const photo = `property-photos/${id(1)}/${id(3)}.jpg`;
  const data = { createdAt: "2026-11-12T09:00:00.000Z", tables: { property: [{ id: id(1), photo_path: photo }], document: [{ path: doc }], reminder: [{}, {}] } };
  const zip = new Set([`documents/${doc}`]);
  assert.deepEqual(checkBackup(data, (entry) => zip.has(entry)), {
    createdAt: "2026-11-12T09:00:00.000Z",
    counts: { companies: 0, properties: 1, leases: 0, costs: 0, reminders: 2, documents: 1 },
    files: 2,
    missing: 1, // the photo
  });
});
