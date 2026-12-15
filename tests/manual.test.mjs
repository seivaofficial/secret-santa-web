// Node 22.22+: node --experimental-strip-types --test tests/manual.test.mjs
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { play } from "../lib/draw.ts";
import { openDb } from "../server/sqlite.ts";

const migrations = new URL("../drizzle/", import.meta.url);
const create = { action: "create", title: "Семья", date: "2099-12-31", name: "Мама", budget: 2000 };
const add = { name: "Алёна", wish: "Красная шаль" };

async function family(t) {
  const db = openDb(":memory:", fileURLToPath(migrations));
  t.after(() => db.close());
  const { code } = (await play(db, "host", create)).game;
  const call = (actor, action, fields = {}) => play(db, actor, { action, code, ...fields });
  const host = (action, fields) => call("host", action, fields);
  const regular = (await call("dad", "join", { name: "Папа", wish: "Велосипед" })).game;
  const { game } = await host("add", add);
  const manual = game.members.find(m => m.manual);
  return { db, code, call, host, game, manual, dadId: regular.myId };
}

test("only the host manages manual invitations and sees their wishes before the draw", async t => {
  const { call, host, game, manual, dadId } = await family(t);
  assert.equal(game.count, 3);
  assert.equal(game.version, 3);
  assert.equal(manual.manualWish, add.wish);
  assert.notEqual(manual.ticket, manual.id);
  assert.match(manual.ticket, /^[a-f0-9-]{36}$/);
  assert.doesNotMatch(JSON.stringify(game), /Велосипед/);
  const me = { memberId: manual.id };
  for (const actor of ["guest", "dad"]) {
    for (const action of ["get", "list"]) {
      const result = await call(actor, action);
      assert.doesNotMatch(JSON.stringify(result), /manual|ticket|Красная шаль/);
      assert.equal(JSON.stringify(result).includes(manual.ticket), false);
    }
    for (const action of ["add", "editManual", "envelope"]) {
      await assert.rejects(call(actor, action, { ...me, ...add }), { status: 403 });
    }
  }
  await assert.rejects(host("envelope", me), { status: 409 });
  await assert.rejects(host("add", { name: "  аЛЕНА " }), { status: 400 });
  await assert.rejects(call("guest", "join", { name: "Алёна", ticket: manual.ticket }), { status: 400 });
  await assert.rejects(host("editManual", { ...me, name: "ПАПА" }), { status: 400 });
  await assert.rejects(host("editManual", { memberId: dadId, name: "Удалён" }), { status: 403 });
  assert.equal((await host("get")).game.version, 3);
  const { game: edited } = await host("editManual", { ...me, name: "Тётя Алёна" });
  assert.deepEqual(edited.members.find(m => m.id === manual.id), { ...manual, name: "Тётя Алёна" });
  assert.equal(edited.version, 4);
  await assert.rejects(host("draw", { version: 3 }), { status: 409 });
  const { game: cleared } = await host("editManual", { ...me, name: "Тётя Алёна", wish: "" });
  assert.equal(cleared.members.find(m => m.id === manual.id).manualWish, "");
  await host("remove", me);
  await assert.rejects(call("guest", "claim", { ticket: manual.ticket }), { status: 409 });
});

test("a ticket claims exactly one seat and cannot be substituted, reused or moved to another game", async t => {
  const { db, host, call, manual } = await family(t);
  const { code: otherCode } = (await play(db, "other", create)).game;
  for (const ticket of [undefined, manual.id, "", "m:" + manual.ticket, manual.ticket + "0"]) {
    await assert.rejects(call("guest", "claim", { ticket }), { status: 409 });
  }
  const invite = { ticket: manual.ticket };
  for (const actor of ["dad", "host"]) await assert.rejects(call(actor, "claim", invite), { status: 409 });
  await assert.rejects(call("guest", "claim", { code: otherCode, ...invite }), { status: 409 });
  await assert.rejects(call("m:" + manual.ticket, "get"), { status: 403 });
  const { game } = await call("guest", "claim", { ...invite, name: "Лишнее имя", wish: "Заменить" });
  assert.equal(game.myId, manual.id);
  assert.equal(game.wish, add.wish);
  assert.equal(game.count, 3);
  assert.deepEqual(game.members.find(m => m.id === manual.id), { id: manual.id, name: add.name, isHost: false });
  assert.doesNotMatch(JSON.stringify(await host("get")), /Красная шаль|manual|ticket/);
  await assert.rejects(host("editManual", { memberId: manual.id, name: "Иное имя" }), { status: 403 });
  for (const actor of ["guest", "other"]) await assert.rejects(call(actor, "claim", invite), { status: 409 });
});

test("pass-the-phone access ends on claim without changing assignments", async t => {
  const { host, call, manual, game, dadId } = await family(t);
  const me = { memberId: manual.id };
  await host("draw", { version: game.version });
  await assert.rejects(host("add", { name: "Коля" }), { status: 409 });
  await assert.rejects(host("editManual", { ...me, name: "Коля" }), { status: 409 });
  for (const memberId of [dadId, game.myId, "fake"]) {
    await assert.rejects(host("envelope", { memberId, ticket: manual.ticket }), { status: 403 });
  }
  await assert.rejects(call("dad", "envelope", me), { status: 403 });
  const { recipient } = await host("envelope", me);
  assert.notEqual(recipient.name, manual.name);
  const own = await host("reveal");
  assert.notEqual(own.recipient.name, recipient.name);
  assert.deepEqual(await host("reveal", { ...me, ticket: manual.ticket }), own);
  const claimed = await call("guest", "claim", { ticket: manual.ticket });
  assert.equal(claimed.game.drawn, true);
  assert.equal(claimed.game.myId, manual.id);
  assert.equal(claimed.game.wish, add.wish);
  assert.deepEqual((await call("guest", "reveal")).recipient, recipient);
  assert.deepEqual(await host("reveal"), own);
  await assert.rejects(host("envelope", me), { status: 403 });
  await assert.rejects(call("another", "claim", { ticket: manual.ticket }), { status: 409 });
});

test("concurrent claims of one place and simultaneous use of two tickets by one person have one winner", async t => {
  const { call, host, manual } = await family(t);
  const claim = (actor, ticket) => call(actor, "claim", { ticket });
  const one = await Promise.allSettled([claim("one", manual.ticket), claim("two", manual.ticket)]);
  assert.equal(one.filter(x => x.status === "fulfilled").length, 1);
  await host("add", { name: "Бабушка" });
  const { game } = await host("add", { name: "Дедушка" });
  const two = await Promise.allSettled(game.members.filter(m => m.manual).map(m => claim("three", m.ticket)));
  assert.equal(two.filter(x => x.status === "fulfilled").length, 1);
  const latest = (await host("get")).game;
  assert.equal(latest.members.filter(m => m.manual).length, 1);
  assert.equal(latest.version, game.version + 1);
});

test("claiming in between the host's read and envelope query also blocks disclosure", async t => {
  const { code, db, call, host, game, manual } = await family(t);
  await host("draw", { version: game.version });
  let intercepted = false;
  const delayed = {
    prepare(sql) {
      const query = db.prepare(sql);
      if (intercepted) return query;
      intercepted = true;
      return { bind: (...args) => ({ async all() {
        const snapshot = await query.bind(...args).all();
        await call("guest", "claim", { ticket: manual.ticket });
        return snapshot;
      } }) };
    },
  };
  await assert.rejects(play(delayed, "host", { action: "envelope", code, memberId: manual.id }), { status: 403 });
});
