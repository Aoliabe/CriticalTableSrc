// The table's system and standard sheet, chosen from the session's Manage window (over HTTP, away from the table).
import { describe, expect, it } from "vitest";
import { member, table, useServer, user } from "./support/server";

useServer();

const file = JSON.stringify({
  format: "criticaltable-system", version: 1, name: "Pulp", rolls: { die: 6, count: 2 },
  resources: [{ name: "Grit", color: "#112233", kind: "value" }], effects: [{ name: "Dazed" }],
  macros: [{ name: "Grit roll", lines: ["/r 2d6+%Grit"] }],
});

describe("Manage → System", () => {
  it("the owner loads a system file and a standard sheet; the table hears it; players may not", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    await ann.enter(t);
    const told = ann.next("system:state");
    const r = await gm.http("POST", `/api/session-system/${t}`, { text: file, title: "pulp.json" });
    expect(r).toMatchObject({ status: 200, body: { name: "Pulp", sheet: null } });
    expect((await told).system).toMatchObject({ name: "Pulp", rolls: { die: 6, count: 2 }, effects: [{ name: "Dazed" }] });
    const res = await ann.ask("resources:list", { session_id: t }, "resources:data");
    expect(res.resources.map((x: any) => x.name)).toEqual(["Grit"]);
    expect((await ann.http("GET", `/api/session-macros/${t}`)).body).toMatchObject({ macros: [{ name: "Grit roll", shared: true }] });

    const s = await gm.http("POST", `/api/session-system/${t}`, { model: { asset: 5, title: "Hero.json" } });
    expect(s).toMatchObject({ status: 200, body: { name: "Pulp", sheet: "Hero.json" } });
    expect((await gm.http("GET", `/api/session-system/${t}`)).body).toEqual({ name: "Pulp", sheet: "Hero.json" });

    expect((await ann.http("POST", `/api/session-system/${t}`, { model: { asset: 5, title: "x.json" } })).status).toBe(403);
    expect((await ann.http("GET", `/api/session-system/${t}`)).status).toBe(403);
    expect((await gm.http("POST", `/api/session-system/${t}`, { text: "not json" })).status).toBe(400);
    expect((await gm.http("POST", `/api/session-system/${t}`, {})).status).toBe(400);
  });

  it("the sheets that came in the file go to their kinds; the others keep theirs", async () => {
    const gm = await user("gm"), t = await table(gm), url = `/api/session-system/${t}`;
    await gm.http("POST", url, { model: { asset: 5, title: "Hero.json" } });
    const ann = await member(gm, t, "player");
    await ann.enter(t);
    const told = ann.next("system:state");
    const r = await gm.http("POST", url, { text: file, title: "pulp.json", models: { pc: { asset: 7, title: "Pulp hero.json", type: "json" }, npc: { asset: "x" } } });
    expect(r).toMatchObject({ status: 200, body: { name: "Pulp", sheet: "Pulp hero.json" } });
    expect((await told).system.models).toMatchObject({ pc: { asset: 7 }, npc: { asset: 5 } });
  });
});
