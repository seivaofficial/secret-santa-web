import assert from "node:assert/strict";
import test from "node:test";
import { splitWish } from "../lib/wish-links.ts";

function parse(text) {
  const parts = splitWish(text);
  assert.equal(parts.map(p => p.text).join(""), text);
  for (const part of parts) {
    assert.ok(part.text.length);
    if (part.href) {
      const url = new URL(part.href);
      assert.ok(["http:", "https:"].includes(url.protocol));
      assert.equal(url.username + url.password, "");
    }
  }
  return parts;
}

test("Plain text, accents, whitespace and punctuation are kept exactly as entered", () => {
  assert.deepEqual(parse(""), []);
  for (const text of [
    "Носки 🧦", " \t\n", "Размер 42.\nДо 2 000 ₽, 31.12.2026.", "Цвет — синий, т.е. тёмный.",
    "г.Москва, ул.Ленина, см.рис. и т.д.", "книга.pdf фото.JPG список.xlsx упаковка.docx рисунок.svg",
  ]) {
    assert.deepEqual(parse(text), [{ text }]);
  }
  assert.deepEqual(parse("🎄\tВот «ozon.ru/t/abc».\r\n"), [
    { text: "🎄\tВот «" },
    { text: "ozon.ru/t/abc", href: "https://ozon.ru/t/abc" },
    { text: "».\r\n" },
  ]);
});

test("A Cyrillic caption or emoji stuck to an address remains outside the link", () => {
  assert.deepEqual(parse("Ссылка:https://ozon.ru/t/X 🎁https://wb.ru/1 ❤️дом.рф"), [
    { text: "Ссылка:" }, { text: "https://ozon.ru/t/X", href: "https://ozon.ru/t/X" },
    { text: " 🎁" }, { text: "https://wb.ru/1", href: "https://wb.ru/1" },
    { text: " ❤️" }, { text: "дом.рф", href: new URL("https://дом.рф").href },
  ]);
  assert.equal(parse("ozon.ru:8443/подарок.pdf")[0].href, new URL("https://ozon.ru:8443/подарок.pdf").href);
});

test("HTTP(S), www and shop domains with no protocol can share a line", () => {
  const text = "HTTP://shop.ru:8080/a, https://www.ozon.ru/product/1. " +
    "Ещё (www.wildberries.ru),wb.ru;market.yandex.ru/card?x=2\nПлед: my-shop.store/item#2";
  assert.deepEqual(parse(text).filter(p => p.href).map(p => p.href), [
    "http://shop.ru:8080/a", "https://www.ozon.ru/product/1", "https://www.wildberries.ru/",
    "https://wb.ru/", "https://market.yandex.ru/card?x=2", "https://my-shop.store/item#2",
  ]);
});

test("Cyrillic host, path, query, fragment and escaped values retain their visible spelling", () => {
  const label = "пример.рф/книги/ёж?цвет=белый&арт=1+2%2F3#отзывы";
  assert.deepEqual(parse(label), [{ text: label, href: new URL("https://" + label).href }]);
  assert.equal(parse("xn--e1afmkfd.xn--p1ai")[0].href, "https://xn--e1afmkfd.xn--p1ai/");
  const complex = "https://ozon.ru/p/a(b)?id=1,2&sku[]=3&text=a%2Bb%20c&token=XYZ==#section-4";
  assert.deepEqual(parse(complex), [{ text: complex, href: complex }]);
});

test("Pairs of parentheses inside a URL survive surrounding quotes and unmatched closers", () => {
  const text = "Варианты: [https://shop.ru/a_(b(c))], (ozon.ru/(abc)). «www.wb.ru/x!»";
  assert.deepEqual(parse(text).filter(p => p.href).map(p => p.text),
    ["https://shop.ru/a_(b(c))", "ozon.ru/(abc)", "www.wb.ru/x"]);
});

test("Never promote e-mail addresses, unsupported schemes, credentials or pasted HTML", () => {
  for (const text of [
    "player+test@example.org", "mailto:player@example.org", "tel:+10000000000", "//shop.ru/path",
    "ftp://shop.ru/file", "file:///shop.ru", "javascript:alert('https://shop.ru')", "javascript:https://shop.ru",
    "🎁javascript:https://shop.ru", "data:text/plain,https://shop.ru", "Ссылка:https://user@shop.ru",
    "data:text/html,<a href='https://shop.ru'>shop.ru</a>", "tg://resolve?domain=shop.ru",
    '<a href="https://shop.ru"> https://shop.ru </a>', '<img src = "https://shop.ru/pic" />',
    "https://user:pwd@ozon.ru", "https://@example.org", "https://shop.ru@bad.example/path",
    "https://user%40mail%2Eru@shop.ru:8080", "https://shop.ru\\@evil.example", "user:pass@shop.ru",
    "https://", "https:///shop.ru", "https://shop..ru", "shop.ru:65536", "shop.ru:invalid", "my-.shop",
    "https://shop.ru/\u202Etitle", "bad_host.ru", "https://localhost/example.com",
  ]) {
    assert.deepEqual(parse(text), [{ text }], text);
  }
});

test("An invalid address stays literal next to a valid wish link", () => {
  assert.deepEqual(parse("a@example.org и ftp://test.ru, потом ozon.ru/t/k!"), [
    { text: "a@example.org и ftp://test.ru, потом " },
    { text: "ozon.ru/t/k", href: "https://ozon.ru/t/k" },
    { text: "!" },
  ]);
});
