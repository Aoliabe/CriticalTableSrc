// db.ts — the database: the connection pool, and the small interface the repositories use.
import "dotenv/config";
import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from "mysql2/promise";

export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

export interface Db {
  /** The rows of a SELECT. */
  rows<T = any>(sql: string, args?: unknown[]): Promise<T[]>;
  /** The first row, or undefined. */
  row<T = any>(sql: string, args?: unknown[]): Promise<T | undefined>;
  /** INSERT, UPDATE or DELETE. */
  run(sql: string, args?: unknown[]): Promise<{ affectedRows: number; insertId: number }>;
  /** All of `work` is saved, or none of it (when it throws). */
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
}

const queries = (on: Pool | PoolConnection) => ({
  async rows<T>(sql: string, args: unknown[] = []) { return (await on.query(sql, args as any[]))[0] as T[]; },
  async row<T>(sql: string, args: unknown[] = []) { return ((await on.query(sql, args as any[]))[0] as T[])[0]; },
  async run(sql: string, args: unknown[] = []) { return (await on.query(sql, args as any[]))[0] as ResultSetHeader; },
});

export function createDb(from: Pool): Db {
  return {
    ...queries(from),
    async transaction(work) {
      const conn = await from.getConnection();
      const inside: Db = { ...queries(conn), transaction: again => again(inside) };
      try {
        await conn.beginTransaction();
        const result = await work(inside);
        await conn.commit();
        return result;
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
  };
}
