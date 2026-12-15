import { inviteLink } from "./browser.ts";
import type { GameSummary } from "./game.ts";

type InviteData = Pick<GameSummary,"title"|"code"|"date"|"budget">;

export function invitation(game: InviteData, origin = window.location.origin) {
  const url = inviteLink(game.code, undefined, origin);
  const date = new Date(game.date+"T12:00:00").toLocaleDateString("ru-RU", {
    day:"numeric", month:"long", year:"numeric"
  }).replace(/\s*г\.$/,"");
  const budget = game.budget ? " · до "+game.budget.toLocaleString("ru-RU")+" ₽" : "";
  const details = date + budget;
  const text = [
    "🎄 Давайте сыграем в Тайного Санту!",
    "«"+game.title+"»",
    "🎁 Обмен подарками — "+details,
    "",
    "Откройте ссылку и нажмите «Участвовать».",
    "Код игры "+game.code,
  ].join("\n");
  const message = text + "\n" + url;
  return {
    title:game.title, code:game.code, details, url, text, message,
    telegram:"https://t.me/share/url?url="+encodeURIComponent(url)+"&text="+encodeURIComponent(text),
    max:"https://max.ru/:share?text="+encodeURIComponent(message)
  };
}

export type Invite = ReturnType<typeof invitation>;

export function canSendImage(file: File): boolean {
  try {
    return !!navigator.share && !!navigator.canShare?.({files:[file]});
  } catch { return false; }
}
