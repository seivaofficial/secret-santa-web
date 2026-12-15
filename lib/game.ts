/** Public JSON contract for POST /api/game. Personal invitations are host-only. */
export const limits = {
  title: 60,
  name: 32,
  wish: 500,
  budget: 1_000_000,
  members: 100,
  minMembers: 3,
} as const;

export type GameRequest =
  | { action: "list" }
  | { action: "create"; title: string; name: string; budget: number | null; date: string; wish?: string }
  | { action: "edit"; code: string; title: string; budget: number | null; date: string; version: number }
  | { action: "cancel"; code: string; version: number }
  | { action: "get" | "leave" | "reveal"; code: string }
  | { action: "join"; code: string; name: string; wish?: string }
  | { action: "add"; code: string; name: string; wish?: string }
  | { action: "editManual"; code: string; memberId: string; name: string; wish?: string }
  | { action: "claim"; code: string; ticket: string }
  | { action: "envelope"; code: string; memberId: string }
  | { action: "pairs"; code: string; giverId?: string }
  | { action: "wish"; code: string; wish: string }
  | { action: "remove"; code: string; memberId: string }
  | { action: "draw"; code: string; version: number };

export type GameSummary = {
  code: string;
  title: string;
  date: string; // YYYY-MM-DD
  budget: number | null; // ₽
  hostName: string;
  count: number;
  drawn: boolean;
  isHost: boolean;
  myId: string | null; // null if the visitor has not joined
};

export type Member = {
  id: string;
  name: string;
  isHost: boolean;
  // Only the host sees these fields, and only for unclaimed manual members.
  manual?: boolean;
  manualWish?: string;
  ticket?: string;
};
export type Game = GameSummary & {
  version: number; // roster and settings version for confirmations
  members: Member[]; // empty for guests
  wish: string; // own wish only, empty for guests
};
export type Recipient = { name: string; wish: string };
export type Pair = { giverId: string; recipientId: string };
export type GameResponse<A extends GameRequest["action"]> =
  A extends "list" ? { games: GameSummary[] } :
  A extends "pairs" ? { pairs: Pair[] } :
  A extends "reveal" | "envelope" ? { recipient: Recipient } :
  A extends "leave" | "cancel" ? { ok: true } :
  { game: Game };

/** Non-2xx responses are safe to display. Refresh the game on HTTP 409. */
export type GameError = { error: string };
