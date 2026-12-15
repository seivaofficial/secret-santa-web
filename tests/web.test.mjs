import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encode } from "uqr";
import { invitation, personalInvitation, canSendImage } from "../lib/invitation.ts";
import { invitationCard } from "../lib/invitation-card.ts";
import { authHeaders, StorageProblem, inviteLink, readInvite } from "../lib/browser.ts";

const origin = "https://santa.example.org";
const code = "123456";
const ticket = "a9298110-0cf1-4e21-98d6-177efdad07c3";
const game = { title:"Семья & друзья + ёлка 🎄 #1?", code, date:"2099-12-31", budget:1500 };

test("Group invitations point only to the public game, never a personal seat", () => {
  const input = {...game, members:[{ticket}], wish:"Посылка", hostName:"Организатор", myId:"private-id"};
  const result = invitation(input, origin + "/?join=999999#seat=" + ticket);
  assert.equal(result.url,origin+"/?join=123456");
  assert.equal(result.personalName, null);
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

test("Personal messages carry one complete invitation through both share URLs", () => {
  const other = "5aabaad1-0562-426b-9d24-e6ceb452db7b";
  const member = { name: "Тётя Маша & К° + ☃️", ticket, id: "member-id", manualWish: "Секретное пожелание" };
  const neighbor = { name: "Другой игрок", ticket: other };
  const input = { ...game, members: [member, neighbor], wish: "Плед", hostName: "Создатель", myId: "host-id" };
  const invite = personalInvitation(input, member, origin + "/old?join=987654#seat=" + other);
  assert.equal(invite.personalName, member.name);
  assert.equal(invite.url, origin + "/?join=" + code + "#seat=" + ticket);
  assert.deepEqual(readInvite(new URL(invite.url)), { code, ticket });
  assert.equal(invite.message, invite.text + "\n" + invite.url);
  assert.ok(invite.text.includes(member.name));
  assert.match(invite.text, /личная одноразовая ссылка/i);
  assert.match(invite.text, /не пересылайте/i);
  assert.doesNotMatch(invite.text, /Код игры|123456|Участвовать/);
  assert.ok(!invite.text.includes(ticket));
  assert.equal(invite.message.split(ticket).length, 2);

  const tg = new URL(invite.telegram), max = new URL(invite.max);
  assert.equal(tg.hash, "");
  assert.equal(max.hash, "");
  assert.equal(tg.searchParams.get("url"), invite.url);
  assert.equal(tg.searchParams.get("text"), invite.text);
  assert.equal(max.searchParams.get("text"), invite.message);
  assert.equal(tg.searchParams.size, 2);
  assert.equal(max.searchParams.size, 1);
  const drawn = personalInvitation({ ...input, drawn: true }, member, origin);
  assert.equal(drawn.url, invite.url);
  assert.match(drawn.text, /жеребьёвка прошла/);
  assert.match(drawn.text, /«Узнать имя»/);
  assert.doesNotMatch(drawn.text, /Участвовать|Код игры|Секретное пожелание/);
  const shareData = JSON.stringify(invite);
  for (const secret of [other, neighbor.name, member.id, member.manualWish, input.wish, input.hostName, input.myId, "987654"]) {
    assert.ok(!shareData.includes(secret));
    assert.ok(!shareData.includes(encodeURIComponent(secret)));
  }
});

test("A missing, spent or malformed personal seat cannot fall back to a group invitation", () => {
  for (const bad of [undefined, null, "", " ", 123, "invalid", ticket + "#more"]) {
    assert.throws(() => personalInvitation(game, { name: "Маша", ticket: bad }, origin));
  }
  assert.throws(() => personalInvitation(game, { name: " ", ticket }, origin));
});

test("A card refuses a stale QR or a personal label paired with a public URL", async () => {
  const personal = personalInvitation(game, { name: "Маша", ticket }, origin);
  const group = invitation(game, origin);
  const groupQR = encode(group.url, { ecc: "M", border: 4 }).data;
  const personalQR = encode(personal.url, { ecc: "M", border: 4 }).data;
  await assert.rejects(invitationCard(personal, groupQR), /Приглашение изменилось/);
  await assert.rejects(invitationCard(group, personalQR), /Приглашение изменилось/);
  await assert.rejects(invitationCard({ ...personal, url: group.url }, groupQR), /Приглашение изменилось/);
});

test("A personal PNG draws only its addressee, private instructions and the correct QR modules", async t => {
  const labels = [], squares = [], pictures = [];
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: text => ({ width: Array.from(text).length * 20 }),
    fillText: text => labels.push(text),
    fillRect(x, y, width, height) { if (width === height) squares.push([x, y, width]); },
    drawImage: image => pictures.push(image.src),
    beginPath() {}, moveTo() {}, arcTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
  };
  const canvas = { getContext: () => ctx, toBlob: (callback, type) => callback(new Blob(["image"], { type })) };
  t.after(() => { delete globalThis.document; delete globalThis.Image; });
  globalThis.document = { createElement: () => canvas };
  globalThis.Image = class { naturalWidth = 1586; naturalHeight = 992; async decode() {} };
  const member = { name: "Вера Ивановна", ticket, manualWish: "Фотоальбом" };
  const room = { ...game, hostName: "Сосед", members: [member, { name: "Наташа" }] };
  const personal = personalInvitation(room, member, origin);
  const qr = encode(personal.url, { ecc: "M", border: 4 });
  const file = await invitationCard(personal, qr.data);
  assert.equal(file.type, "image/png");
  assert.equal(file.name, "secret-santa-personal.png");
  assert.ok(pictures.includes("/art/letter.webp"));
  const text = labels.join("\n");
  assert.ok(labels.includes(member.name));
  assert.match(text, /Личная одноразовая ссылка/);
  assert.match(text, /Не пересылайте/);
  for (const secret of [member.manualWish, room.hostName, room.members[1].name, ticket, code, "123 456", "Код игры"]) {
    assert.ok(!text.includes(secret));
  }
  const scale = squares[0][2];
  const firstX = Math.min(...squares.map(([x]) => x)) - 4 * scale;
  const firstY = Math.min(...squares.map(([, y]) => y)) - 4 * scale;
  const expected = [];
  qr.data.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) expected.push([firstX + scale * x, firstY + scale * y, scale]);
  }));
  assert.deepEqual(squares, expected);

  labels.length = 0;
  const group = invitation(room, origin);
  const familyFile = await invitationCard(group, encode(group.url, { ecc: "M", border: 4 }).data);
  assert.equal(familyFile.name, "secret-santa.png");
  assert.match(labels.join("\n"), /Код игры\s+123 456/);
  assert.ok(!labels.includes(member.name));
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
