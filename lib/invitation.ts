import { inviteLink } from "./browser.ts";
import type { GameSummary, Member } from "./game.ts";

type InviteData = Pick<GameSummary, "title" | "code" | "date" | "budget"> & { drawn?: boolean };

function compose(game: InviteData, url: string, personalName: string | null) {
  const date = new Date(game.date + "T12:00:00").toLocaleDateString("ru-RU", {
    day: "numeric", month: "long", year: "numeric",
  }).replace(/\s*г\.$/, "");
  const budget = game.budget ? " · до " + game.budget.toLocaleString("ru-RU") + " ₽" : "";
  const details = date + budget;
  const text = [
    personalName
      ? "🎄 " + personalName + (game.drawn ? ", жеребьёвка прошла!" : ", вы уже в игре «Тайный Санта»!")
      : "🎄 Давайте сыграем в Тайного Санту!",
    "«" + game.title + "»",
    "🎁 Обмен подарками — " + details,
    "",
    ...(personalName ? [
      game.drawn ? "Откройте ссылку и нажмите «Узнать имя»." : "Откройте ссылку на своём устройстве. Имя вводить не нужно.",
      "Это ваша личная одноразовая ссылка. Не пересылайте её другим.",
      "Потом заходите в «Мои игры» в том же браузере.",
    ] : [
      "Откройте ссылку и нажмите «Участвовать».",
      "Код игры " + game.code,
    ]),
  ].join("\n");
  const message = text + "\n" + url;
  // Pass the complete nested URL as a single value, including the seat fragment.
  // Never serialize a member or game object with its other players' private data.
  return {
    title: game.title, code: game.code, details, url, text, message, personalName,
    telegram: "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text),
    max: "https://max.ru/:share?text=" + encodeURIComponent(message),
  };
}

export type Invite = ReturnType<typeof compose>;

export function invitation(game: InviteData, origin?: string): Invite {
  return compose(game, inviteLink(game.code, undefined, origin), null);
}

export function personalInvitation(
  game: InviteData,
  member: Pick<Member, "name" | "ticket">,
  origin?: string,
): Invite {
  const name = member.name.trim();
  if (!name || typeof member.ticket !== "string" || !member.ticket) {
    throw new Error("Личное приглашение недоступно. Обновите список участников.");
  }
  return compose(game, inviteLink(game.code, member.ticket, origin), name);
}

export function canSendImage(file: File): boolean {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}
