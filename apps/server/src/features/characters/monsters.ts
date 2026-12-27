// monsters.ts — the monsters of a bestiary (shared/bestiary.ts), read from where the file is. Sheets are asked for one at a time and
// the file is big, so what was read is kept in memory for a few minutes. Whoever may see one monster never gets the whole file.
import { BESTIARY, readBestiary, type Bestiary } from "@criticaltable/shared";
import { notFound, upstream } from "../../core/errors";
import type { StoredFile } from "../../core/files";

const KEPT = { ms: 5 * 60_000, files: 8 };

export function createMonsters({ read }: { read(file: StoredFile, max: number): Promise<{ bytes: Buffer } | null> }) {
  const kept = new Map<string, { at: number; bestiary: Promise<Bestiary> }>();

  async function open(file: StoredFile): Promise<Bestiary> {
    const got = await read(file, BESTIARY.bytes);
    if (!got) throw upstream("Could not read the bestiary: is its link public?");
    const bestiary = readBestiary(got.bytes.toString("utf8"));
    if (!bestiary) throw upstream("That file isn't a bestiary");
    return bestiary;
  }

  /** The whole file, checked. `fresh`: not what was read a while ago. */
  function bestiary(file: StoredFile, fresh = false): Promise<Bestiary> {
    const key = `${file.owner} ${file.provider} ${file.link}`, had = kept.get(key), now = Date.now();
    if (!fresh && had && now - had.at < KEPT.ms) return had.bestiary;
    const reading = open(file);
    kept.delete(key);
    kept.set(key, { at: now, bestiary: reading });
    for (const [k, v] of kept) if (kept.size > KEPT.files || now - v.at >= KEPT.ms) kept.delete(k);
    reading.catch(() => { if (kept.get(key)?.bestiary === reading) kept.delete(key); });      // a failure isn't remembered
    return reading;
  }

  return {
    bestiary,
    /** The sheet of the monster of that name. */
    async sheet(file: StoredFile, name: string): Promise<Record<string, unknown>> {
      const m = (await bestiary(file)).monsters.find(x => x.name.toLowerCase() === name.toLowerCase());
      if (!m) throw notFound(`${name} is no longer in the bestiary`);
      return m.sheet;
    },
  };
}
export type Monsters = ReturnType<typeof createMonsters>;
