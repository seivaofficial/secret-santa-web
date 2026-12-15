// Node 22.22+: node --experimental-strip-types --test tests/pairs.test.mjs
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { play } from "../lib/draw.ts";
import { openDb } from "../server/sqlite.ts";

const migrations = new URL("../drizzle/", import.meta.url);
const create = { action: "create", title: "Каникулы", name: "Оля", budget: null, date: "2099-12-31" };

function memory(t) {
  const db = openDb(":memory:", fileURLToPath(migrations));
  t.after(() => db.close());
  return db;
}

async function room(db) {
  const { code } = (await play(db, "owner", create)).game;
  const call = (account, action, fields = {}) => play(db, account, { action, code, ...fields });
  const host = (action, fields) => call("owner", action, fields);
  await call("player", "join", { name: "Ваня", wish: "Самокат" });
  await host("add", { name: "Аня", wish: "Книга" });
  const { game } = await host("add", { name: "Коля", wish: "Чай" });
  const [manual, invite] = game.members.filter(m => m.manual);
  return { code, host, call, game, manual, invite };
}

test("only the organizer can view the exact drawn pairs; personal results stay unchanged", async t => {
  const { host, call, game, manual, invite } = await room(memory(t));
  await assert.rejects(host("pairs"), { status: 409 });
  await assert.rejects(host("pairs", { giverId: manual.id }), { status: 409 });
  await host("draw", { version: game.version });
  const original = await host("pairs");
  assert.deepEqual(Object.keys(original), ["pairs"]);
  const roster = game.members.map(m => m.id);
  assert.deepEqual(original.pairs.map(p => p.giverId), roster);
  assert.deepEqual(original.pairs.map(p => p.recipientId).sort(), roster.slice().sort());
  for (const pair of original.pairs) {
    assert.deepEqual(Object.keys(pair).sort(), ["giverId", "recipientId"]);
    assert.notEqual(pair.giverId, pair.recipientId);
    assert.deepEqual(await host("pairs", { giverId: pair.giverId }), { pairs: [pair] });
  }

  await call("claimed", "claim", { ticket: invite.ticket });
  assert.deepEqual(await host("pairs"), original);
  for (const actor of ["guest", "player", "claimed", "m:" + manual.ticket]) {
    await assert.rejects(call(actor, "pairs"), { status: 403 });
    await assert.rejects(call(actor, "pairs", { giverId: manual.id }), { status: 403 });
  }
  const snapshots = [
    await host("get"), await host("reveal"), await call("player", "get"), await call("player", "reveal"),
    await host("envelope", { memberId: manual.id }), await call("claimed", "reveal"),
  ];
  for (const data of snapshots) assert.doesNotMatch(JSON.stringify(data), /pairs|giverId|recipientId/);
  for (const [giverId, data] of [
    [game.myId, snapshots[1]], [snapshots[2].game.myId, snapshots[3]], [manual.id, snapshots[4]], [invite.id, snapshots[5]],
  ]) {
    const pair = original.pairs.find(p => p.giverId === giverId);
    assert.equal(game.members.find(m => m.id === pair.recipientId).name, data.recipient.name);
  }
  await assert.rejects(host("envelope", { memberId: invite.id }), { status: 403 });
});

test("a malformed selector, wrong field or ID from another game never requests the whole list", async t => {
  const db = memory(t);
  const { host, game, manual } = await room(db);
  const other = (await play(db, "other", create)).game;
  await host("draw", { version: game.version });
  for (const giverId of [undefined, null, false, 0, "", "  ", [], {}, other.myId, manual.ticket, " " + game.myId]) {
    await assert.rejects(host("pairs", { giverId }), { status: 400 });
  }
  await assert.rejects(host("pairs", { memberId: game.myId }), { status: 400 });
  await assert.rejects(host("pairs", { giverID: game.myId }), { status: 400 });
  await assert.rejects(host("pairs", { code: other.code }), { status: 403 });
});

test("SQL rechecks the caller even if the earlier room lookup reported a host", async t => {
  const db = memory(t);
  const { code, host, game } = await room(db);
  await host("draw", { version: game.version });
  let reads = 0;
  const firstReadAsHost = {
    prepare(sql) {
      const query = db.prepare(sql);
      if (reads++ > 0) return query;
      return { bind: (...args) => query.bind(...args.map(v => v === "player" ? "owner" : v)) };
    },
  };
  await assert.rejects(play(firstReadAsHost, "player", { action: "pairs", code }), { status: 403 });
  assert.equal(reads, 2);
});

test("an older completed game needs no migration and reading IDs never changes storage", async t => {
  const db = memory(t);
  const code = "395372";
  const assignments = JSON.stringify({ a: "b", b: "c", c: "a" });
  await db.prepare(`INSERT INTO games (code, host_id, title, date, created_at, assignments)
                    VALUES (?, 'a', 'Зима', '2020-12-31', 1, ?)`).bind(code, assignments).run();
  for (const [id, account] of [["a", "owner"], ["b", "player-b"], ["c", "player-c"]]) {
    await db.prepare(`INSERT INTO players (code, id, name, name_key, account, wish, joined_at)
                      VALUES (?, ?, ?, ?, ?, 'Сюрприз', 1)`).bind(code, id, id, id, account).run();
  }
  const snapshot = () => Promise.all(["games", "players"].map(table => db.prepare("SELECT * FROM " + table).all()));
  const before = await snapshot();
  assert.deepEqual(await play(db, "owner", { code, action: "pairs" }), {
    pairs: [{ giverId: "a", recipientId: "b" }, { giverId: "b", recipientId: "c" }, { giverId: "c", recipientId: "a" }],
  });
  assert.deepEqual(await play(db, "owner", { code, action: "pairs", giverId: "c" }), {
    pairs: [{ giverId: "c", recipientId: "a" }],
  });
  assert.deepEqual(await snapshot(), before);
});
