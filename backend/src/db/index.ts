import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import pg from 'pg';

export type Row = Record<string, any>;

/**
 * Minimal database interface shared by SQLite and PostgreSQL. SQL uses `?` placeholders.
 * `tx` runs a transaction; queries issued anywhere inside its async context join it automatically.
 */
export interface Db {
  readonly dialect: 'sqlite' | 'postgres';
  all<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  tx<T>(fn: () => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const normalize = (params: unknown[] = []): unknown[] =>
  params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));

export function openSqlite(file: string): Db {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');

  const context = new AsyncLocalStorage<boolean>();
  let tail: Promise<unknown> = Promise.resolve();
  // SQLite uses one synchronous connection: serialise work so a transaction is never interleaved.
  const locked = <T>(fn: () => T | Promise<T>): Promise<T> => {
    if (context.getStore()) return Promise.resolve().then(fn);
    const result = tail.then(fn);
    tail = result.catch(() => {});
    return result;
  };
  const prep = (sql: string, params?: unknown[]) => ({ statement: db.prepare(sql), values: normalize(params) as SQLInputValue[] });

  return {
    dialect: 'sqlite',
    all: <T extends Row>(sql: string, params?: unknown[]) =>
      locked(() => { const { statement, values } = prep(sql, params); return statement.all(...values) as T[]; }),
    get: <T extends Row>(sql: string, params?: unknown[]) =>
      locked(() => { const { statement, values } = prep(sql, params); return statement.get(...values) as T | undefined; }),
    run: (sql, params) =>
      locked(() => { const { statement, values } = prep(sql, params); return { changes: Number(statement.run(...values).changes) }; }),
    tx: (fn) => {
      if (context.getStore()) return fn();
      return locked(() =>
        context.run(true, async () => {
          db.exec('BEGIN IMMEDIATE');
          try {
            const value = await fn();
            db.exec('COMMIT');
            return value;
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        }),
      );
    },
    exec: (sql) => locked(() => db.exec(sql)),
    close: () => locked(() => db.close()),
  };
}

export function openPostgres(url: string): Db {
  pg.types.setTypeParser(pg.types.builtins.INT8, Number);
  pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const context = new AsyncLocalStorage<pg.PoolClient>();
  const convert = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
  const query = (sql: string, params?: unknown[]) => (context.getStore() ?? pool).query(convert(sql), normalize(params));

  return {
    dialect: 'postgres',
    all: async <T extends Row>(sql: string, params?: unknown[]) => (await query(sql, params)).rows as T[],
    get: async <T extends Row>(sql: string, params?: unknown[]) => (await query(sql, params)).rows[0] as T | undefined,
    run: async (sql, params) => ({ changes: (await query(sql, params)).rowCount ?? 0 }),
    tx: async (fn) => {
      if (context.getStore()) return fn();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const value = await context.run(client, fn);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    exec: async (sql) => { await (context.getStore() ?? pool).query(sql); },
    close: () => pool.end(),
  };
}

export function openDb(url: string): Db {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) return openPostgres(url);
  if (url.startsWith('sqlite:')) return openSqlite(url.slice('sqlite:'.length));
  throw new Error(`Unsupported DATABASE_URL: ${url.split(':')[0]}`);
}
