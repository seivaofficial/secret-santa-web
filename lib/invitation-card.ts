import { encode } from "uqr";
import { readInvite } from "./browser.ts";
import type { Invite } from "./invitation.ts";

async function artwork(name: string) {
  const image = new Image();
  image.src = "/art/" + name + ".webp";
  return image.decode().then(() => image).catch(() => null);
}

function verifiedQR(invite: Invite, cells: boolean[][]) {
  // A dialog can change from a family invitation to a personal one. Never
  // combine an old QR with another recipient's name, or vice versa.
  const { code, ticket } = readInvite(new URL(invite.url));
  const invalid = () => new Error("Приглашение изменилось. Откройте его ещё раз.");
  if (code !== invite.code || Boolean(ticket) !== Boolean(invite.personalName)) throw invalid();
  const { data, size } = encode(invite.url, { ecc: "M", border: 4 });
  if (cells.length !== size || data.some((row, y) =>
    cells[y]?.length !== size || row.some((value, x) => cells[y][x] !== value)
  )) throw invalid();
  return data;
}

// Generate locally. No names, links or one-time tickets go to an external QR service.
export async function invitationCard(invite: Invite, cells: boolean[][]): Promise<File> {
  const matrix = verifiedQR(invite, cells);
  const personal = invite.personalName;
  const canvas = document.createElement("canvas");
  const w = 1080, h = 1440, mid = w / 2;
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  const ctx = context;
  const [village, emblem] = await Promise.all([
    artwork("village"), artwork(personal ? "letter" : "gift"),
    document.fonts?.load("1000 90px Nunito", "Тайный Санта").catch(() => {}),
    document.fonts?.load("600 42px Onest", "Код игры 123").catch(() => {}),
  ]);

  const gold = "#ffdc75", white = "#ffffff", pale = "#deedff";
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#06133f");
  sky.addColorStop(0.57, "#021550");
  sky.addColorStop(1, "#114591");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  if (village) {
    // Fit the landscape to the width so both snow-covered cabins stay visible.
    const height = w * village.naturalHeight / village.naturalWidth;
    const y = h - height;
    ctx.drawImage(village, 0, y, w, height);
    const fade = ctx.createLinearGradient(0, y, 0, y + 210);
    fade.addColorStop(0, "#021550");
    fade.addColorStop(1, "rgba(2,21,80,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, Math.floor(y), w, 212);
  }
  const glow = ctx.createRadialGradient(mid, 132, 8, mid, 132, 226);
  glow.addColorStop(0, "rgba(255,189,76,.46)");
  glow.addColorStop(1, "rgba(255,189,76,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, 410);

  function box(x: number, y: number, width: number, height: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
  box(29, 29, w - 58, h - 58, 58);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,222,150,.72)";
  ctx.stroke();

  function star(x: number, y: number, r: number) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, d = i % 2 ? r * .29 : r;
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 1.35);
    }
    ctx.closePath();
    ctx.fillStyle = "#ffdf91";
    ctx.fill();
  }
  for (const [x, y, r] of [
    [341, 132, 12], [382, 86, 5], [692, 179, 9], [729, 116, 14],
    [126, 600, 20], [176, 695, 10], [961, 732, 17], [891, 796, 8],
    [130, 865, 9], [939, 540, 8], [134, 186, 7], [913, 203, 6],
  ]) star(x, y, r);
  if (emblem) ctx.drawImage(emblem, 431, 30, 218, 218);
  else star(mid, 142, 55);

  ctx.textBaseline = "middle";
  function label(text: string, y: number, font: string, color: string, width = 930) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, mid, y, width);
  }
  ctx.font = "1000 92px Nunito, sans-serif";
  const first = "Тайный ", second = "Санта";
  const start = (w - ctx.measureText(first + second).width) / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = white;
  ctx.fillText(first, start, 292);
  ctx.fillStyle = gold;
  ctx.fillText(second, start + ctx.measureText(first).width, 292);
  ctx.textAlign = "center";

  // Show one addressee, never the organizer, other players or their wishes.
  const headline = personal || invite.title;
  const headlineFont = personal ? "900 60px Nunito, sans-serif" : "600 42px Onest, sans-serif";
  ctx.font = headlineFont;
  if (ctx.measureText(headline).width > 930) {
    const chars = Array.from(headline);
    const half = Math.ceil(chars.length / 2);
    const space = chars.findIndex((c, i) => c === " " && i >= half - 4 && i <= half + 5);
    const cut = space < 0 ? half : space;
    const font = personal ? "900 46px Nunito, sans-serif" : "600 36px Onest, sans-serif";
    label(chars.slice(0, cut).join("").trim(), 368, font, white);
    label(chars.slice(cut).join("").trim(), 416, font, white);
  } else {
    label(headline, 392, headlineFont, white);
  }
  label(invite.details, 472, "500 36px Onest, sans-serif", pale);

  // Draw complete, integer-sized modules with a four-module clear margin.
  const scale = Math.floor(560 / matrix.length), side = scale * matrix.length;
  const left = Math.floor((w - side) / 2), top = Math.floor(800 - side / 2);
  box(252, 512, 576, 576, 40);
  ctx.fillStyle = white;
  ctx.fill();
  ctx.fillStyle = "#07183c";
  matrix.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) ctx.fillRect(left + x * scale, top + y * scale, scale, scale);
  }));
  label("Наведите камеру телефона на QR-код", 1136, "600 36px Onest, sans-serif", white);
  if (personal) {
    label("Личная одноразовая ссылка", 1204, "900 50px Nunito, sans-serif", gold);
    label("Не пересылайте её другим", 1264, "600 36px Onest, sans-serif", white, 680);
  } else {
    label("Код игры  " + invite.code.slice(0, 3) + " " + invite.code.slice(3), 1204, "900 58px Nunito, sans-serif", gold);
    label(new URL(invite.url).host, 1264, "600 34px Onest, sans-serif", white, 680);
  }

  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("png");
  return new File([blob], personal ? "secret-santa-personal.png" : "secret-santa.png", { type: "image/png" });
}
