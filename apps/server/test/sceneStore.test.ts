// Saving the maps: one write at a time and in order, a failed one tried again, and nothing left behind on shutdown.
import { describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM } from "@criticaltable/shared";
import { createSceneStore } from "../src/features/scene/scene.store";
import type { SavedMap } from "../src/features/scene/scene.repository";

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** A database that takes `slow` ms per write (the first one longer), and fails while `down`. */
function storage(slow: number) {
  const writes: string[] = [];
  let down = false, first = true;
  return {
    writes,
    setDown(v: boolean) { down = v; },
    async load() { return { maps: [], active: null, monsterHp: null, sharedSight: false, spectatorsSeeAll: false, system: DEFAULT_SYSTEM, measures: true }; },
    async saveTable() {},
    async saveMap(_s: string, _i: number, m: SavedMap) {
      const name = m.name;                                        // what was there when the write began
      const long = first;
      first = false;
      await wait(long ? slow * 3 : slow);
      if (down) throw new Error("disk");
      writes.push(name);
    },
    async removeMap() {},
  };
}

describe("saving the maps", () => {
  it("writes one change after the other, never an older one last", async () => {
    const db = storage(40), store = createSceneStore(db, 10), m = (await store.table("t")).maps[0]!;
    m.name = "one"; store.saveSoon("t", m);
    await wait(20);                                               // the first write is under way, and slow
    m.name = "two"; store.saveSoon("t", m);
    await wait(250);
    expect(db.writes).toEqual(["one", "two"]);
  });

  it("tries a failed write again, and writes what's waiting on shutdown", async () => {
    const db = storage(1), store = createSceneStore(db, 10), m = (await store.table("t")).maps[0]!;
    db.setDown(true);
    m.name = "kept"; store.saveSoon("t", m);
    await wait(40);
    expect(db.writes).toEqual([]);
    db.setDown(false);
    await wait(80);                                               // again by itself
    expect(db.writes).toEqual(["kept"]);
    db.setDown(true);
    m.name = "last"; store.saveSoon("t", m);
    await wait(25);                                               // failed; the server stops before it's tried again
    db.setDown(false);
    await store.flush();
    expect(db.writes).toEqual(["kept", "last"]);
  });
});
