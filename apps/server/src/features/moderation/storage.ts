// storage.ts — how full the server is, for the admin page: the database, the disk it's on, and the accounts that take the most.
import { promises as fs } from "fs";
import { LIMITS } from "@criticaltable/shared";
import type { Db } from "../../core/db";

/** From here on the admin page warns. */
const FULL = 0.7;
export type AccountRoom = { id: number; name: string; email: string; sheets: number; maps: number; characters: number; tables: number };
export type Storage = {
  /** bytes, by MySQL's own count (up to a day old) */
  database: number; biggest: { table: string; bytes: number }[];
  /** null when the disk can't be asked */
  disk: { total: number; free: number } | null;
  full: boolean; sheetsMax: number; accounts: AccountRoom[];
};

export function createServerStorage(db: Db, diskOf: (dir: string) => Promise<{ total: number; free: number } | null> = diskSpace) {
  return async (): Promise<Storage> => {
    const [tables, accounts, dir] = await Promise.all([
      db.rows("SELECT table_name AS name, data_length + index_length AS bytes FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY bytes DESC"),
      db.rows(`SELECT u.user_id AS id, u.display_name AS name, u.email, COALESCE(c.characters, 0) AS characters, COALESCE(s.tables, 0) AS tables,
                      COALESCE(v.bytes, 0) + COALESCE(w.bytes, 0) + COALESCE(h.bytes, 0) + COALESCE(k.bytes, 0) AS sheets, COALESCE(m.bytes, 0) AS maps
                 FROM users u
                 LEFT JOIN (SELECT user_id, COUNT(*) AS characters FROM user_characters GROUP BY user_id) c ON c.user_id = u.user_id
                 LEFT JOIN (SELECT user_id, COUNT(*) AS \`tables\` FROM sessions GROUP BY user_id) s ON s.user_id = u.user_id
                 ${["values:v", "versions:w", "shadows:h"].map(x => x.split(":")).map(([table, as]) => `LEFT JOIN (SELECT c.user_id, SUM(t.bytes) AS bytes
                    FROM character_sheet_${table} t JOIN user_characters c ON c.character_id = t.character_id GROUP BY c.user_id) ${as} ON ${as}.user_id = u.user_id`).join("\n")}
                 LEFT JOIN (SELECT a.user_id, SUM(t.bytes) AS bytes FROM asset_sheets t JOIN user_assets a ON a.asset_id = t.asset_id GROUP BY a.user_id) k ON k.user_id = u.user_id
                 LEFT JOIN (SELECT s.user_id, SUM(${["tokens", "fog", "drawings", "walls", "lights", "shades", "pictures"].map(k => `COALESCE(LENGTH(x.${k}), 0)`).join(" + ")}) AS bytes
                    FROM session_maps x JOIN sessions s ON s.session_id = x.session_id GROUP BY s.user_id) m ON m.user_id = u.user_id
                ORDER BY sheets + maps DESC LIMIT 15`),
      db.row("SELECT @@datadir AS dir"),
    ]);
    const disk = (await diskOf(String(dir?.dir ?? ""))) ?? await diskOf(process.cwd());       // MySQL may be on another machine
    return {
      database: tables.reduce((sum, t) => sum + Number(t.bytes ?? 0), 0),
      biggest: tables.slice(0, 5).map(t => ({ table: t.name, bytes: Number(t.bytes ?? 0) })),
      disk, full: !!disk && disk.free < disk.total * (1 - FULL), sheetsMax: LIMITS.accountSheets,
      accounts: accounts.map(a => ({ ...a, sheets: Number(a.sheets), maps: Number(a.maps), characters: Number(a.characters), tables: Number(a.tables) })) as AccountRoom[],
    };
  };
}
export type ServerStorage = ReturnType<typeof createServerStorage>;

async function diskSpace(dir: string) {
  const s = dir ? await fs.statfs(dir).catch(() => null) : null;
  return s && { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
}
