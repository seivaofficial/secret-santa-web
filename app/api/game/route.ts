import { createHash } from "node:crypto";
import { GameFault, play, type DB } from "../../../lib/draw.ts";

const maxBytes = 16_384;

function reply(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(status === 405 ? { Allow: "POST" } : {}),
    },
  });
}

function browserAccount(request: Request): string {
  // The secret stays in browser storage. Only its digest reaches SQLite.
  const key = request.headers.get("x-santa-guest");
  if (!key || !/^[a-f0-9]{64}$/.test(key)) {
    throw new GameFault("Не удалось узнать этот браузер. Обновите страницу и попробуйте ещё раз.", 401);
  }
  return createHash("sha256").update(key, "ascii").digest("hex");
}

async function readInput(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new GameFault("Отправьте данные игры в формате JSON.", 415);
  }
  if (Number(request.headers.get("content-length")) > maxBytes) throw new GameFault("Слишком длинный запрос.", 413);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new GameFault("Слишком длинный запрос.", 413);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new GameFault("Не удалось прочитать данные. Попробуйте ещё раз.");
  }
}

export async function POST(request: Request, db: DB): Promise<Response> {
  try {
    if (request.method !== "POST") throw new GameFault("Этот запрос не поддерживается.", 405);
    const account = browserAccount(request);
    return reply(await play(db, account, await readInput(request)));
  } catch (error) {
    if (error instanceof GameFault) return reply({ error: error.message }, error.status);
    // Keep SQL errors, personal data and browser keys out of responses.
    return reply({ error: "Не удалось связаться с игрой. Попробуйте ещё раз." }, 500);
  }
}
