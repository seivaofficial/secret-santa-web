// Node 22.22+: node --experimental-strip-types --test tests/sqlite.test.mjs
import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { play, GameFault } from "../lib/draw.ts";
import { openDb } from "../server/sqlite.ts";

const migrations = fileURLToPath(new URL("../drizzle", import.meta.url));
const create = { action: "create", title: "Новый год", date: "2099-12-31", name: "Мама", budget: null };

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), "santa-sqlite-"));
  const path = join(dir, "data", "santa.db");
  const connections = [];
  t.after(() => {
    for (const db of connections) db.close();
    rmSync(dir, { recursive: true });
  });
  return {
    dir,
    open(source = migrations) {
      const db = openDb(path, source);
      connections.push(db);
      return db;
    },
  };
}

test("WAL, busy timeout, foreign keys and rollback of an entire write batch", async t => {
  const db = temporary(t).open();
  assert.equal((await db.prepare("PRAGMA journal_mode").first()).journal_mode, "wal");
  assert.equal((await db.prepare("PRAGMA busy_timeout").first()).timeout, 5000);
  assert.equal((await db.prepare("PRAGMA foreign_keys").first()).foreign_keys, 1);

  const insert = db.prepare("INSERT INTO games (code, title, date, host_id, created_at) VALUES (?, 'A', '2099-12-31', 'h', 1)");
  const badPlayer = db.prepare("INSERT INTO players VALUES ('x', '999999', 'a', 'n', 'n', '', 1)");
  await assert.rejects(db.batch([insert.bind("123456"), badPlayer]), /FOREIGN KEY/);
  assert.equal(await db.prepare("SELECT * FROM games").first(), null);

  const results = await db.batch([insert.bind("123456"), insert.bind("123457")]);
  assert.deepEqual(results.map(r => r.meta.changes), [1, 1]);
  assert.deepEqual((await db.prepare("SELECT code FROM games ORDER BY code").all()).results,
    [{ code: "123456" }, { code: "123457" }]);
});

test("a failed migration leaves no partial schema and applied migrations cannot drift", async t => {
  const temp = temporary(t);
  const dir = join(temp.dir, "drizzle");
  mkdirSync(dir);
  const first = join(dir, "0000.sql");
  const second = join(dir, "0001.sql");
  writeFileSync(first, "CREATE TABLE flags (value INTEGER NOT NULL);");
  writeFileSync(second, "INSERT INTO flags VALUES (1); INSERT INTO missing VALUES (2);");
  assert.throws(() => temp.open(dir), /no such table/);
  writeFileSync(second, "INSERT INTO flags VALUES (1);");
  temp.open(dir).close();
  const db = temp.open(dir);
  assert.deepEqual((await db.prepare("SELECT * FROM flags").all()).results, [{ value: 1 }]);
  db.close();
  writeFileSync(second, "INSERT INTO flags VALUES (3);");
  assert.throws(() => temp.open(dir), /modified/);
});

test("game survives restart, simultaneous draws produce one winner and reveal stays private", async t => {
  const temp = temporary(t);
  const db = temp.open();
  const { game } = await play(db, "host", create);
  const { code } = game;
  assert.equal((await play(db, "host", create)).game.code, code);
  await Promise.all(["Аня", "Ваня"].map(name => play(db, name, { action: "join", code, name, wish: "Книга" })));
  const draw = { action: "draw", code, version: 3 };
  await assert.rejects(play(db, "Аня", draw), { status: 403 });
  const results = await Promise.allSettled([play(db, "host", draw), play(db, "host", draw)]);
  const failed = results.filter(r => r.status === "rejected");
  assert.equal(failed.length, 1);
  assert.ok(failed[0].reason instanceof GameFault);
  assert.equal(failed[0].reason.status, 409);
  const reveal = { action: "reveal", code };
  const before = await play(db, "host", reveal);
  assert.equal(before.recipient.wish, "Книга");
  assert.notEqual(before.recipient.name, create.name);
  db.close();

  const reopened = temp.open();
  assert.deepEqual(await play(reopened, "host", reveal), before);
  assert.equal((await play(reopened, "Аня", { action: "list" })).games[0].drawn, true);
  assert.deepEqual((await play(reopened, "guest", { action: "get", code })).game.members, []);
  await assert.rejects(play(reopened, "guest", reveal), { status: 403 });
  await assert.rejects(play(reopened, "host", draw), { status: 409 });
});

test("cancelling a room also removes all its members", async t => {
  const db = temporary(t).open();
  const { code } = (await play(db, "host", create)).game;
  await play(db, "dad", { action: "join", code, name: "Папа" });
  await play(db, "host", { action: "cancel", code, version: 2 });
  assert.equal(await db.prepare("SELECT * FROM players WHERE code = ?").bind(code).first(), null);
});
