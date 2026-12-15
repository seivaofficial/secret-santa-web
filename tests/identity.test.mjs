// Node 22.22+: node --experimental-strip-types --test tests/identity.test.mjs
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { POST } from "../app/api/game/route.ts";
import { openDb } from "../server/sqlite.ts";

const migrations = fileURLToPath(new URL("../drizzle", import.meta.url));
const create = { action: "create", title: "Праздник", date: "2099-12-31", name: "Нина", budget: null };
const key = () => randomBytes(32).toString("hex");
const digest = value => createHash("sha256").update(value).digest("hex");

function memory(t) {
  const db = openDb(":memory:", migrations);
  t.after(() => db.close());
  return db;
}

async function call(db, secret, input, expected = 200, extra = {}) {
  const headers = new Headers({ "Content-Type": "application/json", ...extra });
  if (secret !== undefined) headers.set("x-santa-guest", secret);
  const response = await POST(new Request("https://example.test/api/game", {
    method: "POST", headers, body: typeof input === "string" ? input : JSON.stringify(input),
  }), db);
  assert.equal(response.status, expected);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(response.headers.has("set-cookie"), false);
  const data = await response.json();
  if (expected >= 400) assert.deepEqual(Object.keys(data), ["error"]);
  if (secret?.length >= 63) {
    assert.equal(JSON.stringify(data).includes(secret), false);
    assert.equal(JSON.stringify(data).includes(digest(secret)), false);
  }
  return data;
}

test("only a 64-character lowercase hexadecimal browser header authenticates a request", async t => {
  const db = memory(t);
  const valid = "ba".repeat(32);
  for (const invalid of [
    undefined, "", valid.slice(1), valid + "1", valid.toUpperCase(),
    valid.slice(1) + "G", "g".repeat(64), valid + ", " + valid,
  ]) {
    await call(db, invalid, { ...create, account: valid, guest: valid }, 401, {
      Cookie: "session=" + valid, Authorization: "Bearer " + valid,
    });
  }
  assert.deepEqual(await call(db, valid, { action: "list" }), { games: [] });
  assert.equal(await db.prepare("SELECT * FROM players").first(), null);
});

test("only a digest reaches storage and reopening the same browser restores its games", async t => {
  const dir = mkdtempSync(join(tmpdir(), "santa-browser-"));
  const path = join(dir, "family.db");
  let db = openDb(path, migrations);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });

  const owner = key();
  const second = key();
  const { game } = await call(db, owner, create);
  const { code, myId } = game;
  const joined = await call(db, second, { action: "join", code, name: "Елена" });
  assert.notEqual(joined.game.myId, myId);
  const players = await db.prepare("SELECT account FROM players ORDER BY account").all();
  assert.deepEqual(players.results.map(p => p.account), [digest(owner), digest(second)].sort());
  db.close();
  const bytes = readFileSync(path);
  assert.equal(bytes.includes(owner), false);
  assert.equal(bytes.includes(second), false);

  db = openDb(path, migrations);
  const back = await call(db, owner, { action: "get", code }, 200, { "User-Agent": "Another version" });
  assert.deepEqual([back.game.myId, back.game.isHost], [myId, true]);
  const mine = await call(db, second, { action: "list" });
  assert.deepEqual(mine.games.map(g => g.myId), [joined.game.myId]);
  const other = await call(db, second, { ...create, title: "Другая семья" });
  assert.notEqual(other.game.myId, joined.game.myId);
  assert.equal((await call(db, second, { action: "list" })).games.length, 2);
  assert.equal((await call(db, owner, { action: "list" })).games.length, 1);
});

test("a public member ID, another browser or a stored digest cannot take over a room", async t => {
  const db = memory(t);
  const owner = key();
  const guest = key();
  const { game } = await call(db, owner, create);
  const { code, myId } = game;
  for (const other of [guest, digest(owner)]) {
    const spoofed = { code, account: digest(owner), myId, isHost: true };
    const result = await call(db, other, { ...spoofed, action: "get" });
    assert.deepEqual([result.game.myId, result.game.isHost, result.game.members], [null, false, []]);
    await call(db, other, { ...spoofed, action: "cancel", version: game.version }, 403);
    assert.deepEqual(await call(db, other, { action: "list" }), { games: [] });
  }
  const added = await call(db, owner, { action: "add", code, name: "Галя" });
  const place = added.game.members.find(m => m.manual);
  const claimed = await call(db, guest, { action: "claim", code, ticket: place.ticket });
  assert.equal(claimed.game.myId, place.id);
  assert.equal((await db.prepare("SELECT account FROM players WHERE id = ?").bind(place.id).first()).account, digest(guest));
  await call(db, key(), { action: "claim", code, ticket: place.ticket }, 409);
  assert.equal((await call(db, guest, { action: "get", code })).game.myId, place.id);
});

test("invalid JSON, unexpected media type and oversized UTF-8 do not write to storage", async t => {
  const db = memory(t);
  const owner = key();
  await call(db, owner, "{", 400);
  await call(db, owner, create, 415, { "Content-Type": "text/plain" });
  await call(db, owner, { ...create, extra: "Я".repeat(8192) }, 413);
  assert.deepEqual(await call(db, owner, { action: "list" }), { games: [] });
  const unavailable = { prepare() { throw new Error("Private data " + owner); } };
  await call(unavailable, owner, { action: "list" }, 500);
});
