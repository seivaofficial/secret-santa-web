import { limits, type Game, type GameRequest, type GameResponse, type GameSummary, type Pair, type Recipient } from "./game.ts";

// Write batches must commit as a unit or roll back all their statements.
type WriteResult = { meta: { changes: number } };

export interface GameStatement {
  bind(...values: (string | number | null)[]): GameStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<WriteResult>;
}

export interface DB {
  prepare(sql: string): GameStatement;
  batch(statements: GameStatement[]): Promise<WriteResult[]>;
}
type Input = Record<string, unknown>;
type Reply = GameResponse<GameRequest["action"]>;

export class GameFault extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const changed = () => new GameFault("Игра изменилась. Проверьте список участников и настройки ещё раз.", 409);
const closed = () => new GameFault("Жеребьёвка уже прошла. Состав и условия игры менять нельзя.", 409);
const forbidden = () => new GameFault("Это может сделать только организатор игры.", 403);
const duplicateName = () => new GameFault("Такое имя уже есть. Добавьте фамилию или её первую букву.");
const personal = () => new GameFault("Этот участник уже играет самостоятельно.", 403);
const expired = () => new GameFault("Личная ссылка больше не действует. Обратитесь к организатору.", 409);
const notDrawn = () => new GameFault("Жеребьёвка ещё не прошла.", 409);

function clean(value: unknown, field: "title" | "name" | "wish") {
  if (typeof value !== "string") throw new GameFault("Проверьте заполненные поля.");
  const multiline = field === "wish";
  const text = value.normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/gu, "")
    .trim();
  const result = multiline ? text : text.replace(/\s+/gu, " ");
  if (!multiline && !/[\p{L}\p{N}\p{S}]/u.test(result)) {
    throw new GameFault(field === "name" ? "Укажите, как вас зовут." : "Укажите название игры.");
  }
  if (result.length > limits[field]) {
    const label = { title: "Название", name: "Имя", wish: "Пожелание" }[field];
    throw new GameFault(`${label} слишком длинное. Максимум ${limits[field]} символов.`);
  }
  return result;
}

function profile(body: Input) {
  const name = clean(body.name, "name");
  const key = name.normalize("NFKC").toLowerCase().replace(/ё/g, "е")
    .replace(/[\p{Cf}\ufe0f]/gu, "").replace(/\s+/gu, " ").trim();
  return { name, key, wish: clean(body.wish ?? "", "wish") };
}

function settings(body: Input) {
  const title = clean(body.title, "title");
  const { budget, date } = body;
  if (budget !== null && (typeof budget !== "number" || !Number.isSafeInteger(budget) ||
      budget < 1 || budget > limits.budget)) {
    throw new GameFault("Укажите целую сумму от 1 до 1 000 000 ₽ или оставьте поле пустым.");
  }
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new GameFault("Выберите дату обмена подарками.");
  }
  // A calendar day can still be today on the other side of the date line.
  const earliestToday = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (date < earliestToday) throw new GameFault("Выберите сегодняшнюю или более позднюю дату.");
  return { title, budget, date };
}

// Rejection sampling avoids bias when the range does not divide 2^32.
function randomBelow(n: number) {
  const bound = 2 ** 32 - (2 ** 32 % n);
  const value = new Uint32Array(1);
  do { crypto.getRandomValues(value); } while (value[0] >= bound);
  return value[0] % n;
}

// Link a uniformly shuffled circle. Everyone gives and receives exactly once,
// and nobody draws themselves or forms a two-person exchange.
export function deal(ids: string[]) {
  if (ids.length < limits.minMembers || new Set(ids).size !== ids.length) {
    throw new GameFault("Для жеребьёвки нужны хотя бы три разных участника.");
  }
  const circle = [...ids];
  for (let i = circle.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [circle[i], circle[j]] = [circle[j], circle[i]];
  }
  const pairs: Record<string, string> = Object.create(null);
  circle.forEach((id, i) => { pairs[id] = circle[(i + 1) % circle.length]; });
  return pairs;
}

async function list(db: DB, account: string): Promise<GameSummary[]> {
  const { results } = await db.prepare(`
    SELECT g.code, g.title, g.date, g.budget, h.name AS hostName, me.id AS myId,
           (SELECT count(*) FROM players p WHERE p.code = g.code) AS count,
           g.assignments IS NOT NULL AS drawn, g.host_id = me.id AS isHost
      FROM players me
      JOIN games g ON g.code = me.code
      JOIN players h ON h.id = g.host_id
     WHERE me.account = ?
     ORDER BY g.created_at DESC, g.code`).bind(account)
    .all<Omit<GameSummary, "drawn" | "isHost"> & { drawn: number; isHost: number }>();
  return results.map(row => ({ ...row, drawn: Boolean(row.drawn), isHost: Boolean(row.isHost) }));
}

type Row = Pick<Game, "title" | "budget" | "date" | "version"> & {
  drawn: number; id: string; name: string; isHost: number; me: number; wish: string | null;
  ticket: string | null;
};

async function read(db: DB, account: string, code: string): Promise<Game> {
  // A single snapshot never selects the assignment map or real account keys.
  // Only the host can manage wishes and invitations for unclaimed places.
  const { results } = await db.prepare(`
    SELECT g.title, g.date, g.budget, g.version, g.assignments IS NOT NULL AS drawn,
           p.id, p.name, p.id = g.host_id AS isHost, p.account = ? AS me,
           CASE WHEN p.account = ? OR (h.account = ? AND substr(p.account, 1, 2) = 'm:') THEN p.wish END AS wish,
           CASE WHEN h.account = ? AND substr(p.account, 1, 2) = 'm:' THEN substr(p.account, 3) END AS ticket
      FROM games g JOIN players p ON g.code = p.code
      JOIN players h ON h.id = g.host_id
     WHERE g.code = ?
     ORDER BY isHost DESC, p.joined_at, p.id`).bind(account, account, account, account, code).all<Row>();
  const host = results.find(row => row.isHost);
  if (!host) throw new GameFault("Игра не найдена. Проверьте код или попросите новую ссылку.", 404);
  const me = results.find(row => row.me);
  return {
    code, title: host.title, date: host.date, budget: host.budget, version: host.version,
    count: results.length, drawn: Boolean(host.drawn), hostName: host.name,
    isHost: Boolean(me?.isHost), myId: me?.id ?? null, wish: me?.wish ?? "",
    members: me ? results.map(row => ({
      id: row.id, name: row.name, isHost: Boolean(row.isHost),
      ...(me.isHost && row.ticket ? { manual: true, manualWish: row.wish ?? "", ticket: row.ticket } : {}),
    })) : [],
  };
}

async function create(db: DB, account: string, body: Input) {
  const { title, date, budget } = settings(body);
  const { name, key, wish } = profile(body);
  const id = crypto.randomUUID();
  const now = Date.now();
  // Coalesce a double tap or an immediate retry with the first create request.
  const duplicate = `SELECT g.code FROM players h JOIN games g ON h.id = g.host_id
    WHERE h.account = ? AND g.created_at >= ? AND g.title = ? AND g.date = ?
      AND g.budget IS ? AND h.name_key = ? AND h.wish = ?`;
  const args = [account, now - 10_000, title, date, budget, key, wish];
  for (let i = 0; i < 10; i++) {
    const code = String(100_000 + randomBelow(900_000));
    const [created] = await db.batch([
      db.prepare(`
        INSERT INTO games (code, host_id, title, date, budget, created_at)
        SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (${duplicate})
        ON CONFLICT(code) DO NOTHING`).bind(code, id, title, date, budget, now, ...args),
      // The UUID check prevents adding a player to another room on a code collision.
      db.prepare(`
        INSERT INTO players (id, code, account, name, name_key, wish, joined_at)
        SELECT host_id, code, ?, ?, ?, ?, ? FROM games WHERE code = ? AND host_id = ?`)
        .bind(account, name, key, wish, now, code, id),
    ]);
    if (created.meta.changes) return read(db, account, code);
    const existing = await db.prepare(duplicate).bind(...args).first<{ code: string }>();
    if (existing) return read(db, account, existing.code);
  }
  throw new GameFault("Не удалось подобрать свободный код. Попробуйте ещё раз.", 503);
}

async function join(db: DB, account: string, code: string, body: Input, hostId: string | null = null) {
  const { name, key, wish } = profile(body);
  const id = crypto.randomUUID();
  // A member ID is visible to everyone in the room. A private invitation
  // must use a separate, unpredictable value that can be consumed once.
  const player = hostId ? "m:" + crypto.randomUUID() : account;
  // Each batch runs as one transaction. Only the winning insert can
  // increment the version, and no insert can take place after a draw.
  const [inserted] = await db.batch([
    db.prepare(`
      INSERT INTO players (id, code, account, name, name_key, wish, joined_at)
      SELECT ?, code, ?, ?, ?, ?, ? FROM games
       WHERE code = ? AND assignments IS NULL AND (? IS NULL OR host_id = ?)
         AND (SELECT count(*) FROM players WHERE code = ?) < ?
      ON CONFLICT DO NOTHING`).bind(id, player, name, key, wish, Date.now(), code, hostId, hostId, code, limits.members),
    db.prepare(`
      UPDATE games SET version = version + 1
       WHERE code = ? AND EXISTS (SELECT 1 FROM players WHERE code = ? AND id = ?)`).bind(code, code, id),
  ]);
  const game = await read(db, account, code);
  if (hostId ? inserted.meta.changes : game.myId) return game;
  if (game.drawn) throw closed();
  if (game.count >= limits.members) throw new GameFault("В игре уже 100 участников. Свободных мест нет.", 409);
  throw duplicateName();
}

async function editManual(db: DB, account: string, game: Game, body: Input) {
  const member = game.members.find(m => m.id === body.memberId);
  if (!member?.ticket) throw personal();
  const { code, myId } = game;
  const { name, key, wish } = profile(body);
  const player = "m:" + member.ticket;
  // Re-check ownership and draw state at write time. A concurrent claim
  // changes the account, so this edit can never follow the new owner.
  const [, updated] = await db.batch([
    db.prepare(`
      UPDATE OR IGNORE players SET name = ?, name_key = ?, wish = coalesce(?, wish)
       WHERE code = ? AND id = ? AND account = ?
         AND EXISTS (SELECT 1 FROM games WHERE code = ? AND host_id = ? AND assignments IS NULL)`)
      .bind(name, key, body.wish === undefined ? null : wish, code, member.id, player, code, myId),
    db.prepare(`
      UPDATE games SET version = version + 1
       WHERE code = ? AND host_id = ? AND assignments IS NULL
         AND EXISTS (SELECT 1 FROM players WHERE code = ? AND id = ? AND account = ? AND name_key = ?)`)
      .bind(code, myId, code, member.id, player, key),
  ]);
  const latest = await read(db, account, code);
  if (updated.meta.changes) return latest;
  if (latest.drawn) throw closed();
  if (!latest.members.some(m => m.ticket === member.ticket)) throw changed();
  throw duplicateName();
}

async function claim(db: DB, account: string, game: Game, ticket: unknown) {
  if (game.myId) throw new GameFault("Вы уже участвуете в этой игре. Передайте ссылку её получателю.", 409);
  if (typeof ticket !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ticket)) throw expired();
  const { code } = game;
  const player = "m:" + ticket;
  // The unique (account, code) index and exact match on the unspent ticket
  // protect against a second claim or simultaneous join. Never rewrite the ID.
  const [, claimed] = await db.batch([
    db.prepare(`
      UPDATE games SET version = version + 1
       WHERE code = ? AND EXISTS (SELECT 1 FROM players WHERE code = ? AND account = ?)
         AND NOT EXISTS (SELECT 1 FROM players WHERE code = ? AND account = ?)`)
      .bind(code, code, player, code, account),
    db.prepare("UPDATE OR IGNORE players SET account = ? WHERE code = ? AND account = ?")
      .bind(account, code, player),
  ]);
  if (!claimed.meta.changes) throw expired();
  return read(db, account, code);
}

async function remove(db: DB, code: string, id: string) {
  const [updated] = await db.batch([
    db.prepare(`
      UPDATE games SET version = version + 1
       WHERE code = ? AND assignments IS NULL AND host_id <> ?
         AND EXISTS (SELECT 1 FROM players WHERE code = ? AND id = ?)`).bind(code, id, code, id),
    db.prepare(`
      DELETE FROM players WHERE code = ? AND id = ?
         AND EXISTS (SELECT 1 FROM games WHERE code = ? AND assignments IS NULL AND host_id <> ?)`)
      .bind(code, id, code, id),
  ]);
  if (!updated.meta.changes) throw changed();
}

// Only the current giver may reveal. For a pass-the-phone envelope, verify
// host access and the unspent manual ticket in this same recipient query.
async function reveal(db: DB, code: string, account: string, ticket: string | null = null) {
  const recipient = await db.prepare(`
    SELECT recipient.name, recipient.wish
      FROM players giver JOIN games g ON giver.code = g.code
      JOIN players recipient ON recipient.code = g.code
       AND recipient.id = json_extract(g.assignments, '$.' || giver.id)
     WHERE giver.account = ? AND giver.code = ?
       AND (? IS NULL OR EXISTS (SELECT 1 FROM players WHERE id = g.host_id AND account = ?))`)
    .bind(ticket ? "m:" + ticket : account, code, ticket, account).first<Recipient>();
  if (!recipient) throw ticket ? personal() : notDrawn();
  return { recipient };
}

async function hostPairs(db: DB, account: string, game: Game, body: Input) {
  if (!game.isHost) throw forbidden();
  if (!game.drawn) throw notDrawn();

  // Only an omitted selector means "all". Reject null, empty, mistyped or
  // foreign IDs instead of silently broadening a request for one participant.
  const invalid = () => new GameFault("Выберите участника из списка этой игры.");
  if (Object.keys(body).some(key => !["action", "code", "giverId"].includes(key))) throw invalid();
  let giverId: string | null = null;
  if ("giverId" in body) {
    const id = body.giverId;
    if (typeof id !== "string" || !id.trim() || !game.members.some(m => m.id === id)) throw invalid();
    giverId = id;
  }

  // Recheck the authenticated host and draw in the query itself. Only local
  // member IDs pass this boundary, even for a previously claimed invitation.
  const { results } = await db.prepare(`
    SELECT giver.id AS giverId, recipient.id AS recipientId
      FROM games g
      JOIN players host ON host.code = g.code AND host.id = g.host_id
      JOIN players giver ON giver.code = g.code
      JOIN players recipient ON recipient.code = g.code
       AND recipient.id = json_extract(g.assignments, '$.' || giver.id)
     WHERE g.code = ? AND host.account = ? AND g.assignments IS NOT NULL
       AND (? IS NULL OR giver.id = ?)
     ORDER BY (giver.id = g.host_id) DESC, giver.joined_at, giver.id`)
    .bind(game.code, account, giverId, giverId).all<Pair>();
  if (!results.length) throw forbidden();
  if (results.length !== (giverId === null ? game.count : 1)) throw changed();
  return { pairs: results };
}

export async function play(db: DB, account: string, input: unknown): Promise<Reply> {
  if (account.startsWith("m:")) throw new GameFault("Откройте личную ссылку в своём браузере.", 403);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new GameFault("Проверьте данные игры.");
  const body = input as Input;
  const { action, code } = body;
  if (action === "list") return { games: await list(db, account) };
  if (action === "create") return { game: await create(db, account, body) };
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw new GameFault("Введите 6 цифр кода игры.");
  if (action === "join") return { game: await join(db, account, code, body) };

  const game = await read(db, account, code);
  if (action === "get") return { game };
  if (action === "claim") return { game: await claim(db, account, game, body.ticket) };
  if (!game.myId) throw new GameFault("Вы не участвуете в этой игре.", 403);
  if (action === "pairs") return hostPairs(db, account, game, body);
  if (action === "reveal") return reveal(db, code, account);
  if (action === "envelope") {
    if (!game.isHost) throw forbidden();
    if (!game.drawn) throw notDrawn();
    const member = game.members.find(m => m.id === body.memberId);
    if (!member?.ticket) throw personal();
    return reveal(db, code, account, member.ticket);
  }
  if (action === "wish") {
    const result = await db.prepare("UPDATE players SET wish = ? WHERE code = ? AND id = ? AND account = ?")
      .bind(clean(body.wish, "wish"), code, game.myId, account).run();
    if (!result.meta.changes) throw changed();
    return { game: await read(db, account, code) };
  }
  if (game.drawn) throw closed();
  if (action === "leave") {
    if (game.isHost) throw new GameFault("Организатор не может покинуть свою игру.", 403);
    await remove(db, code, game.myId);
    return { ok: true };
  }
  if (!game.isHost) throw forbidden();
  if (action === "add") return { game: await join(db, account, code, body, game.myId) };
  if (action === "editManual") return { game: await editManual(db, account, game, body) };
  if (action === "remove") {
    if (body.memberId === game.myId) throw new GameFault("Организатор не может удалить себя.");
    const member = game.members.find(m => m.id === body.memberId);
    if (!member) throw changed();
    await remove(db, code, member.id);
    return { game: await read(db, account, code) };
  }

  // Check both the version the host saw and the version at the instant of
  // the write, so a late change to the roster cannot silently alter the draw.
  if (body.version !== game.version) throw changed();
  const guard = "WHERE code = ? AND host_id = ? AND version = ? AND assignments IS NULL";
  const args = [code, game.myId, game.version];
  if (action === "cancel") {
    const result = await db.prepare(`DELETE FROM games ${guard}`).bind(...args).run();
    if (!result.meta.changes) throw changed();
    return { ok: true };
  }
  let operation: GameStatement;
  if (action === "edit") {
    const { title, budget, date } = settings(body);
    operation = db.prepare(`
      UPDATE games SET title = ?, date = ?, budget = ?, version = version + 1 ${guard}`)
      .bind(title, date, budget, ...args);
  } else if (action === "draw") {
    const assignments = deal(game.members.map(m => m.id));
    operation = db.prepare(`UPDATE games SET assignments = ? ${guard}`).bind(JSON.stringify(assignments), ...args);
  } else {
    throw new GameFault("Неизвестное действие.");
  }
  if (!(await operation.run()).meta.changes) throw changed();
  return { game: await read(db, account, code) };
}
