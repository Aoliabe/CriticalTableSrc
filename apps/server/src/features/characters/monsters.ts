// monsters.ts — the monsters of a bestiary (shared/bestiary.ts), read from where the file is. Sheets are asked for one at a time and
// the file is big, so what was read is kept in memory for a few minutes. Whoever may see one monster never gets the whole file.
import { BESTIARY, monsterIn, readBestiary, type Bestiary } from "@criticaltable/shared";
import { notFound, upstream } from "../../core/errors";
import type { StoredFile } from "../../core/files";

/** `bytes`: of all the files kept, as text. */
const KEPT = { ms: 5 * 60_000, bytes: 24 * 1024 * 1024 };

export function createMonsters({ read }: { read(file: StoredFile, max: number): Promise<{ bytes: Buffer } | null> }) {
  const kept = new Map<string, { at: number; bytes: number; bestiary: Promise<Bestiary> }>();

  async function open(file: StoredFile, weigh: (bytes: number) => void): Promise<Bestiary> {
    const got = await read(file, BESTIARY.bytes);
    if (!got) throw upstream("Could not read the bestiary: is its link public?");
    weigh(got.bytes.length);
    const bestiary = readBestiary(got.bytes.toString("utf8"));
    if (!bestiary) throw upstream("That file isn't a bestiary");
    return bestiary;
  }

  /** The old ones go, and the oldest of the rest while together they're too big. */
  function tidy() {
    let total = [...kept.values()].reduce((sum, k) => sum + k.bytes, 0);
    for (const [k, v] of kept) if (total > KEPT.bytes || Date.now() - v.at >= KEPT.ms) { kept.delete(k); total -= v.bytes; }
  }

  /** The whole file, checked. `fresh`: not what was read a while ago. */
  function bestiary(file: StoredFile, fresh = false): Promise<Bestiary> {
    const key = `${file.owner} ${file.provider} ${file.link}`, had = kept.get(key), now = Date.now();
    if (!fresh && had && now - had.at < KEPT.ms) return had.bestiary;
    const reading = open(file, bytes => { const it = kept.get(key); if (it?.bestiary === reading) { it.bytes = bytes; tidy(); } });
    kept.delete(key);
    kept.set(key, { at: now, bytes: 0, bestiary: reading });
    tidy();
    reading.catch(() => { if (kept.get(key)?.bestiary === reading) kept.delete(key); });      // a failure isn't remembered
    return reading;
  }

  return {
    bestiary,
    /** The sheet of the monster with that id, or else of that name. */
    async sheet(file: StoredFile, name: string, id?: string | null): Promise<Record<string, unknown>> {
      const m = monsterIn((await bestiary(file)).monsters, name, id);
      if (!m) throw notFound(`${name} is no longer in the bestiary`);
      return m.sheet;
    },
  };
}
export type Monsters = ReturnType<typeof createMonsters>;
