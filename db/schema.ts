import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const games = sqliteTable("games", {
  code: text("code").primaryKey(),
  title: text("title").notNull(),
  date: text("date").notNull(),
  budget: integer("budget"),
  createdAt: integer("created_at").notNull(),
  hostId: text("host_id").notNull(),
  version: integer("version").notNull().default(1),
  // Written once, atomically. Maps game-specific player IDs to recipient IDs.
  assignments: text("assignments", { mode: "json" }).$type<Record<string, string>>(),
});

export const players = sqliteTable("players", {
  id: text("id").primaryKey(),
  code: text("code").notNull().references(() => games.code, { onDelete: "cascade" }),
  account: text("account").notNull(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull(),
  wish: text("wish").notNull(),
  joinedAt: integer("joined_at").notNull(),
}, table => [
  uniqueIndex("players_by_account").on(table.account, table.code),
  uniqueIndex("players_by_name").on(table.code, table.nameKey),
]);
