import type { GameRequest, GameResponse } from "./game";
import { authHeaders, StorageProblem } from "./browser";

export class GameProblem extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T extends GameRequest>(query: T, signal?: AbortSignal): Promise<GameResponse<T["action"]>> {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal?.addEventListener("abort", stop, { once: true });
  const timeout = setTimeout(stop, 15000);
  try {
    const res = await fetch("/api/game", {
      method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(query), cache: "no-store", redirect: "error",
    });
    const data = await res.json();
    if (!res.ok) throw new GameProblem((data as {error?:string}).error || "Не получилось. Попробуйте снова.", res.status);
    return data as GameResponse<T["action"]>;
  } catch (err) {
    if (err instanceof GameProblem || err instanceof StorageProblem) throw err;
    throw new GameProblem("Нет связи с Сантой. Проверьте интернет и попробуйте ещё раз.", 0);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", stop);
  }
}

export function isoDate(date = new Date()) {
  return date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
export function prettyDate(iso: string, full = false) {
  const d = new Date(iso + "T12:00:00");
  if (!Number.isFinite(+d)) return "Выберите дату";
  return d.toLocaleDateString("ru-RU", {day:"numeric", month:"long",
    year: full || d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined
  }).replace(/\s*г\.$/, "");
}
export function prettyBudget(n: number | null) {
  return n ? "до " + n.toLocaleString("ru-RU") + " ₽" : "Без лимита";
}
export function people(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 14 ? "ов" : n % 10 === 1 ? "" : [2,3,4].includes(n%10) ? "а" : "ов";
  return n + " участник" + suffix;
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.cssText = "position:fixed;left:0;top:0;opacity:0;font-size:16px;";
    el.setAttribute("readonly", "");
    document.body.appendChild(el);
    try { el.focus(); el.select(); return document.execCommand("copy"); }
    catch { return false; } finally { el.remove(); }
  }
}
