const storageKey = "santa.browser.v1";
const gameCode = /^\d{6}$/;
const personal = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export class StorageProblem extends Error {}

/** Keep the browser key out of URLs, outgoing invitations and application logs. */
export function authHeaders(): Record<string,string> {
  try {
    const storage = window.localStorage;
    let key = storage.getItem(storageKey);
    if (!key || !/^[0-9a-f]{64}$/.test(key)) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      key = Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
      storage.setItem(storageKey,key);
      if (storage.getItem(storageKey) !== key) throw new Error();
    }
    return { "x-santa-guest": key };
  } catch {
    // Don't consume a personal invitation if this browser cannot remember it.
    throw new StorageProblem("Браузер не может сохранить вход. Разрешите сохранение данных сайта или откройте ссылку в обычном браузере.");
  }
}

export type Invitation = { code:string; ticket?:string };

export function readInvite(url: URL): Invitation {
  const code = url.searchParams.get("join") || url.searchParams.get("code") || "";
  if (!gameCode.test(code)) return { code:"" };
  const ticket = new URLSearchParams(url.hash.slice(1)).get("seat");
  if (ticket !== null) {
    if (!personal.test(ticket)) throw new Error("Личная ссылка неполная. Попросите организатора отправить её ещё раз.");
    return { code, ticket };
  }
  return { code };
}

export function inviteLink(code:string, ticket?:string, origin = window.location.origin): string {
  if (!gameCode.test(code) || (ticket !== undefined && !personal.test(ticket))) throw new Error("Проверьте приглашение.");
  const url = new URL("/",origin);
  url.searchParams.set("join",code);
  // A fragment keeps the one-time seat out of the initial HTTP request.
  if (ticket) url.hash = "seat=" + ticket;
  return url.href;
}

export function haptic(kind:"light"|"selection"|"success"|"error" = "light") {
  if (typeof navigator.vibrate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try { navigator.vibrate(kind === "success" ? 20 : kind === "error" ? [18,50,18] : 8); } catch {}
}
