import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { invitation, canSendImage } from "../lib/invitation.ts";
import { authHeaders, StorageProblem, inviteLink, readInvite } from "../lib/browser.ts";

const origin = "https://santa.example.org";
const code = "123456";
const ticket = "a9298110-0cf1-4e21-98d6-177efdad07c3";
const game = { title:"Семья & друзья + ёлка 🎄 #1?", code, date:"2099-12-31", budget:1500 };

test("Every shared message points to the same public game, never a personal seat", () => {
  const input = {...game, members:[{ticket}], wish:"Посылка", hostName:"Организатор", myId:"private-id"};
  const result = invitation(input, origin + "/?join=999999#seat=" + ticket);
  assert.equal(result.url,origin+"/?join=123456");
  const tg = new URL(result.telegram), max = new URL(result.max);
  assert.equal(tg.origin+tg.pathname, "https://t.me/share/url");
  assert.equal(max.origin+max.pathname, "https://max.ru/:share");
  assert.equal(tg.searchParams.get("url"), result.url);
  assert.equal(tg.searchParams.get("text"), result.text);
  assert.equal(max.searchParams.get("text"), result.message);
  assert.equal(result.message, result.text + "\n" + result.url);
  assert.equal(result.message.split(result.url).length, 2);
  assert.ok(result.text.includes(game.title));
  assert.ok(result.text.includes(code));
  assert.match(result.text, /31 декабря 2099/);
  assert.match(result.text, /1\s500 ₽/);
  for (const secret of [ticket,input.wish,input.hostName,input.myId,"999999"]) {
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});

test("No amount is added when the organiser leaves the budget empty", () => {
  const message = invitation({...game,budget:null}, origin).message;
  assert.doesNotMatch(message,/₽|null|undefined/);
});

test("A personal seat travels only in the URL fragment, round trips and rejects partial links", () => {
  const url = new URL(inviteLink(code, ticket, origin));
  assert.deepEqual(readInvite(url), {code,ticket});
  assert.equal(url.pathname+url.search, "/?join=123456");
  assert.ok(!url.search.includes(ticket));
  assert.deepEqual(readInvite(new URL(inviteLink(code, undefined, origin))), {code});
  assert.throws(()=>readInvite(new URL(origin+"/?join=123456#seat=invalid")));
  assert.throws(()=>inviteLink(code,"invalid",origin));
  assert.throws(()=>inviteLink("1234",undefined,origin));
  assert.deepEqual(readInvite(new URL(origin+"/?join=1234567")),{code:""});
});

test("A browser keeps a random identity, and a blocked store prevents losing a seat", t => {
  t.after(()=>{delete globalThis.window});
  const values = new Map();
  globalThis.window={localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}};
  const key=authHeaders()["x-santa-guest"];
  assert.match(key,/^[a-f0-9]{64}$/);
  assert.equal(authHeaders()["x-santa-guest"],key);
  assert.ok(!inviteLink(code,undefined,origin).includes(key));
  values.clear();
  assert.notEqual(authHeaders()["x-santa-guest"],key);
  globalThis.window={get localStorage(){throw new Error("disabled")}};
  assert.throws(authHeaders,StorageProblem);
});

test("Offer file sharing only when the device accepts a PNG file", t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,"navigator");
  t.after(()=>{ if(original) Object.defineProperty(globalThis,"navigator",original); else delete globalThis.navigator; });
  const file=new File(["card"],"secret-santa.png",{type:"image/png"});
  const browser={share:async()=>{},canShare:({files})=>files[0]===file};
  Object.defineProperty(globalThis,"navigator",{value:browser, configurable:true});
  assert.equal(canSendImage(file),true);
  browser.canShare=()=>false;
  assert.equal(canSendImage(file),false);
  browser.canShare=()=>{throw new Error("not supported")};
  assert.equal(canSendImage(file),false);
  delete browser.canShare;
  assert.equal(canSendImage(file),false);
});

test("Installation always starts at the public home screen with both icon sizes", ()=>{
  const manifest=JSON.parse(readFileSync(new URL("../public/manifest.webmanifest",import.meta.url),"utf8"));
  assert.equal(manifest.start_url,"/");
  assert.equal(manifest.display,"standalone");
  assert.equal(manifest.scope,"/");
  assert.deepEqual(manifest.icons.map(i=>i.sizes),["192x192","512x512"]);
});
