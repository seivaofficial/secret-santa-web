type WishPart = { text: string; href?: string };

// Russian captions and emoji are often pasted directly before a shop URL.
// Never consume an ASCII scheme such as "javascript:" as a caption.
const opening = /^(?:[а-яё]+:|[«„“‘"'`([{•—–\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F])+/iu;
const trailing = /[.,!?;:…»”’"'“`]+$/u;
const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
const fileName = /\.(?:pdf|docx?|xlsx?|pptx?|txt|rtf|jpe?g|png|webp|heic|gif|svg|tiff?|mp[34]|avi|mov|zip|rar)$/i;
const abbreviation = /^(?:г|ул|кв|рис|см|стр|пр-т)\.(?!рф$)[а-яё]+$/iu;

// A comma inside a URL can be part of a product filter. Split adjacent
// links only when the next part also looks like a domain or an HTTP URL.
const nextLink = /[,;](?=(?:https?:\/\/|[\p{L}\d-]+\.[\p{L}]))/iu;

function trimEnd(value: string): string {
  let link = value.replace(trailing, "");
  while (link) {
    const close = link[link.length - 1];
    const open = pairs[close];
    if (!open || link.split(open).length >= link.split(close).length) break;
    link = link.slice(0, -1).replace(trailing, "");
  }
  return link;
}

function destination(link: string): string | undefined {
  const explicit = /^https?:\/\//i.test(link);
  const host = link.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0];
  // Require a domain as the entire authority. This rejects mail, credentials
  // (including an empty user), other schemes and protocol-relative URLs.
  if (!/^(?:[\p{L}\p{M}\d-]+\.)+(?:\p{L}{2,63}|xn--[a-z\d-]+)(?::\d{1,5})?$/iu.test(host)
      || /[<>\\“”«»"\p{Cc}\p{Cf}]/u.test(link)) return;
  if (!explicit && !/^www\./i.test(host) && (fileName.test(host) || abbreviation.test(host))) return;
  try {
    const url = new URL(explicit ? link : "https://" + link);
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    if (url.username || url.password || url.hostname.length > 253) return;
    if (url.hostname.split(".").some(part => part.startsWith("-") || part.endsWith("-") || part.length > 63)) return;
    return url.href;
  } catch {
    return;
  }
}

/** Render the text of each part verbatim. Only href is normalized. */
export function splitWish(text: string): WishPart[] {
  if (!text) return [];
  // Never interpret attributes or visible labels inside pasted HTML.
  if (/<\/?[a-z][^>]*>/i.test(text)) return [{ text }];

  const parts: WishPart[] = [];
  let cursor = 0;
  for (const chunk of text.matchAll(/\S+/gu)) {
    // For example, the comma in "data:text/plain,https://…" is not a
    // separator between two links. A numeric port is part of a hostname.
    const raw = chunk[0].replace(opening, "");
    if (/^(?!https?:\/\/)[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(raw)) continue;
    let offset = chunk.index;
    for (const token of chunk[0].split(nextLink)) {
      const prefix = token.match(opening)?.[0].length ?? 0;
      const start = offset + prefix;
      offset += token.length + 1;
      const label = trimEnd(token.slice(prefix));
      const href = destination(label);
      if (!href) continue;
      if (cursor < start) parts.push({ text: text.slice(cursor, start) });
      parts.push({ text: label, href });
      cursor = start + label.length;
    }
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
