import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import type { DB, GameStatement } from "../lib/draw.ts";

// Both callers run only synchronous work inside a transaction. No other
// incoming request can interleave statements on this connection.
function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = work();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

function migrate(db: DatabaseSync, dir: string) {
  const files = readdirSync(dir).filter(name => name.endsWith(".sql")).sort();
  if (!files.length) throw new Error("No SQL migrations found in " + dir);

  transaction(db, () => {
    db.exec("CREATE TABLE IF NOT EXISTS santa_migrations (file TEXT PRIMARY KEY, digest TEXT NOT NULL)");
    const check = db.prepare("SELECT digest FROM santa_migrations WHERE file = ?");
    const record = db.prepare("INSERT INTO santa_migrations (file, digest) VALUES (?, ?)");
    for (const name of files) {
      const sql = readFileSync(join(dir, name), "utf8");
      const digest = createHash("sha256").update(sql).digest("hex");
      const previous = check.get(name);
      if (previous) {
        if (previous.digest !== digest) throw new Error("Applied migration was modified: " + name);
        continue;
      }
      // Drizzle's statement breakpoints are SQL line comments.
      db.exec(sql);
      record.run(name, digest);
    }
  });
}

export function openDb(path: string, migrationsDir: string): DB & { close(): void } {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
    migrate(db, migrationsDir);
  } catch (error) {
    db.close();
    throw error;
  }

  // A statement belongs to this connection only. Binding does not mutate a
  // previous set of parameters, even if a statement is reused within a batch.
  class Query implements GameStatement {
    readonly #statement: StatementSync;
    readonly #values: SQLInputValue[];

    constructor(statement: StatementSync, values: SQLInputValue[] = []) {
      this.#statement = statement;
      this.#values = values;
    }

    bind(...values: SQLInputValue[]) {
      return new Query(this.#statement, values);
    }

    async first<T>(): Promise<T | null> {
      const row = this.#statement.get(...this.#values);
      return row ? { ...row } as T : null;
    }

    async all<T>() {
      const rows = this.#statement.all(...this.#values);
      return { results: rows.map(row => ({ ...row }) as T) };
    }

    write() {
      const { changes } = this.#statement.run(...this.#values);
      return { meta: { changes: Number(changes) } };
    }

    async run() {
      return this.write();
    }
  }

  return {
    prepare(sql) { return new Query(db.prepare(sql)); },
    async batch(queries) {
      return transaction(db, () => queries.map(query => {
        if (!(query instanceof Query)) throw new Error("Foreign SQLite statement");
        return query.write();
      }));
    },
    close() { if (db.isOpen) db.close(); },
  };
}
