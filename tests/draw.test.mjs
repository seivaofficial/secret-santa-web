// Node 22.22+: node --experimental-strip-types --test tests/draw.test.mjs
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { POST } from "../app/api/game/route.ts";
import { deal } from "../lib/draw.ts";
import { openDb } from "../server/sqlite.ts";

// Real HTTP handler and SQLite queries, with synthetic browser keys only.
const db = openDb(":memory:", fileURLToPath(new URL("../drizzle", import.meta.url)));
after(() => db.close());

const settings = { title: "Наш семейный праздник", date: "2099-12-31", budget: 2000 };
const create = { ...settings, action: "create", name: "Мама", wish: "Сказки" };

async function call(actor, body, expected = 200) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (actor) headers["x-santa-guest"] = createHash("sha256").update(actor).digest("hex");
  const response = await POST(new Request("https://localhost/api/game", {
    method: "POST", body: JSON.stringify(body), headers,
  }), db);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const value = await response.json();
  if (expected) assert.equal(response.status, expected, JSON.stringify(value));
  if (!response.ok) {
    assert.deepEqual(Object.keys(value), ["error"]);
    assert.equal(typeof value.error, "string");
  }
  return { ...value, status: response.status };
}

test("a draw forms one circle for every supported group size", () => {
  assert.throws(() => deal(["1", "2"]));
  assert.throws(() => deal(["1", "2", "1"]));
  for (let n = 3; n <= 100; n++) {
    const ids = Array.from({ length: n }, (_, i) => String(i));
    const pairs = deal(ids);
    const visited = new Set();
    let id = ids[0];
    while (!visited.has(id)) {
      visited.add(id);
      id = pairs[id];
    }
    assert.deepEqual(visited, new Set(ids));
    assert.equal(id, ids[0]);
  }
});

test("authentication, invalid requests, missing room and calendar dates", async () => {
  await call(null, { action: "list" }, 401);
  await call("a", { action: "get", code: "1234" }, 400);
  await call("a", { action: "get", code: "000000" }, 404);
  for (const change of [
    { title: " " }, { name: "\u200b" }, { name: "Ж".repeat(33) }, { wish: "ф".repeat(501) },
    { budget: 0 }, { budget: 1.5 }, { budget: 1_000_001 }, { date: "2099-02-29" }, { date: "2001-01-01" },
  ]) await call("a", { ...create, ...change }, 400);
});

test("duplicate taps, same-name collisions and public vs private responses", async () => {
  const requests = await Promise.all(Array.from({ length: 3 }, () => call("a", { ...create, budget: null })));
  const { code } = requests[0].game;
  assert.match(code, /^\d{6}$/);
  assert.ok(requests.every(({ game }) => game.code === code && game.isHost && game.myId));
  assert.equal((await call("a", { action: "list" })).games.length, 1);
  const { game: guest } = await call("guest", { action: "get", code });
  assert.deepEqual([guest.members, guest.myId, guest.wish, guest.hostName], [[], null, "", "Мама"]);
  await call("guest", { action: "wish", code, wish: "Не моё" }, 403);
  await call("guest", { action: "join", code, name: "  мАма  " }, 400);
  const joins = await Promise.all(["one", "two"].map((actor, i) =>
    call(actor, { action: "join", code, name: i ? "  Алёна" : "АЛЕНА" }, null)));
  assert.deepEqual(joins.map(r => r.status).sort(), [200, 400]);
  const winner = joins[0].status === 200 ? "one" : "two";
  const again = await call(winner, { action: "join", code, name: "Кто-то" });
  assert.equal(again.game.count, 2);
  assert.equal(again.game.version, 2);
  assert.doesNotMatch(JSON.stringify(again), /Сказки|account|assignments|name_key/);
  await call("a", { action: "draw", code, version: 2 }, 400);
});

test("host permissions, settings, departure, removal and cancellation", async () => {
  const { code, myId } = (await call("b", create)).game;
  const { game: user } = await call("member", { action: "join", code, name: "Тётя" });
  for (const action of ["edit", "remove", "cancel", "draw"]) {
    await call("member", { action, code, ...settings, version: user.version, memberId: myId }, 403);
  }
  await call("b", { action: "leave", code }, 403);
  await call("b", { action: "remove", code, memberId: myId }, 400);
  const edit = { action: "edit", code, ...settings, budget: null, title: "Друзья" };
  await call("b", { ...edit, version: 1 }, 409);
  const { game } = await call("b", { ...edit, version: 2 });
  assert.deepEqual([game.title, game.version, game.budget], ["Друзья", 3, null]);
  const removed = await call("b", { action: "remove", code, memberId: user.myId });
  assert.equal(removed.game.version, 4);
  assert.deepEqual((await call("member", { action: "list" })).games, []);
  const rejoined = await call("member", { action: "join", code, name: "Тётя" });
  assert.notEqual(rejoined.game.myId, user.myId);
  await call("b", { action: "remove", code, memberId: user.myId }, 409);
  await call("member", { action: "leave", code });
  await call("b", { action: "cancel", code, version: 5 }, 409);
  assert.equal((await call("b", { action: "cancel", code, version: 6 })).ok, true);
  await call("b", { action: "get", code }, 404);
  assert.deepEqual((await call("b", { action: "list" })).games, []);
});

test("a draw is permanent even under concurrency and reveal always uses the caller", async () => {
  const { code } = (await call("c", create)).game;
  const people = { c: "Мама", d: "Папа", e: "Внук", f: "Бабушка" };
  for (const actor of ["d", "e", "f"]) {
    await call(actor, { action: "join", code, name: people[actor], wish: "Идея " + actor });
  }
  const draw = { action: "draw", code, version: 4 };
  await call("c", { ...draw, version: 3 }, 409);
  await call("c", { action: "reveal", code }, 409);
  const draws = await Promise.all([call("c", draw, null), call("c", draw, null)]);
  assert.deepEqual(draws.map(r => r.status).sort(), [200, 409]);
  const room = draws.find(r => r.game).game;
  assert.equal(room.drawn, true);
  assert.doesNotMatch(JSON.stringify(room), /Идея|account|assignments|recipient/);
  for (const action of ["draw", "edit", "cancel", "remove"]) await call("c", { ...draw, action }, 409);
  await call("d", { action: "leave", code }, 409);
  await call("guest", { action: "join", code, name: "Друг" }, 409);
  await call("guest", { action: "reveal", code }, 403);
  const recipients = new Set();
  for (const [actor, name] of Object.entries(people)) {
    const { recipient } = await call(actor, { action: "reveal", code });
    assert.notEqual(recipient.name, name);
    const target = Object.keys(people).find(id => people[id] === recipient.name);
    assert.equal(recipient.wish, target === "c" ? "Сказки" : "Идея " + target);
    assert.deepEqual(Object.keys(recipient).sort(), ["name", "wish"]);
    recipients.add(recipient.name);
    await call(target, { action: "wish", code, wish: "Чай" });
    const repeat = await call(actor, { action: "reveal", code, memberId: room.myId, account: "c" });
    assert.deepEqual(repeat.recipient, { name: recipient.name, wish: "Чай" });
  }
  assert.deepEqual(recipients, new Set(Object.values(people)));
});

test("a late join and a draw confirmed on the old roster cannot both succeed", async () => {
  const { code } = (await call("owner", create)).game;
  await call("x", { action: "join", code, name: "Первый" });
  await call("y", { action: "join", code, name: "Второй" });
  const results = await Promise.all([
    call("owner", { action: "draw", code, version: 3 }, null),
    call("z", { action: "join", code, name: "Третий" }, null),
  ]);
  assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
  const { game } = await call("owner", { action: "get", code });
  assert.equal(game.count, game.drawn ? 3 : 4);
});
