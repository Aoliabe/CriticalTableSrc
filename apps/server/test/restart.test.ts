// The admin's restart alert: only an admin sends or cancels it; every socket gets it, also those that connect later.
import { RESTART_DEFAULT_MESSAGE } from "@criticaltable/shared";
import { io as connect } from "socket.io-client";
import { describe, expect, it } from "vitest";
import { PASSWORD, Person, address, pause, query, useServer, user } from "./support/server";

useServer();

/** A socket with nobody logged in, listening before it connects. */
const socket = () => connect(address(), { transports: ["websocket"], forceNew: true, reconnection: false, autoConnect: false });

async function admin() {
  const a = await user("admin");
  await query("UPDATE users SET is_admin = 1 WHERE user_id = ?", [a.id]);
  expect((await a.http("POST", "/api/admin/unlock", { password: PASSWORD })).status).toBe(200);
  return a;
}

describe("restart alert", () => {
  it("only an admin, after the password, sends it", async () => {
    const someone = await user();
    expect((await someone.http("POST", "/api/admin/restart-alert", { hours: 0, minutes: 5 })).status).toBe(404);
    const locked = await user("admin");
    await query("UPDATE users SET is_admin = 1 WHERE user_id = ?", [locked.id]);
    expect((await locked.http("POST", "/api/admin/restart-alert", { hours: 0, minutes: 5 })).status).toBe(403);
    expect((await new Person().http("POST", "/api/admin/restart-alert", { minutes: 5 })).status).toBe(401);
  });

  it("refuses a time that isn't one", async () => {
    const a = await admin();
    for (const body of [{ hours: 0, minutes: 0 }, { minutes: 60 }, { hours: -1, minutes: 5 }, { hours: 1.5 }, { hours: 999 }, { minutes: 5, message: "x".repeat(501) }])
      expect((await a.http("POST", "/api/admin/restart-alert", body)).status).toBe(400);
  });

  it("reaches every socket, logged in or not, now and later, until cancelled", async () => {
    const a = await admin();
    const player = await (await user()).connect();
    const stranger = await new Person().connect();
    const toPlayer = player.next("restart:alert"), toStranger = stranger.next("restart:alert");
    const before = Date.now();
    const sent = await a.http("POST", "/api/admin/restart-alert", { hours: 1, minutes: 30, message: "Back in %time" });
    expect(sent.status).toBe(200);
    for (const got of [await toPlayer, await toStranger]) {
      expect(got.alert.message).toBe("Back in %time");
      expect(got.alert.at - got.now).toBeGreaterThan(90 * 60_000 - 5000);
      expect(got.alert.at - got.now).toBeLessThanOrEqual(90 * 60_000);
      expect(Math.abs(got.now - before)).toBeLessThan(5000);
    }

    const late = socket();
    const greeted = new Promise<any>(ok => late.once("restart:alert", ok));
    late.connect();
    expect((await greeted).alert.id).toBe(sent.body.alert.id);
    expect((await a.http("GET", "/api/admin/restart-alert")).body.alert.id).toBe(sent.body.alert.id);
    late.disconnect();

    const gone = player.next("restart:alert");
    expect((await a.http("POST", "/api/admin/restart-alert/cancel")).status).toBe(200);
    expect((await gone).alert).toBeNull();
    expect((await a.http("GET", "/api/admin/restart-alert")).body.alert).toBeNull();

    const fresh = socket(), heard: unknown[] = [];
    fresh.on("restart:alert", d => heard.push(d));
    await new Promise(ok => fresh.once("connect", () => ok(null)).connect());
    await pause(300);
    expect(heard).toEqual([]);
    fresh.disconnect();
  });

  it("the default message goes out as '' so each page shows it in its own language", async () => {
    const a = await admin();
    const r = await a.http("POST", "/api/admin/restart-alert", { hours: "0", minutes: "15", message: RESTART_DEFAULT_MESSAGE });
    expect(r.body.alert.message).toBe("");
    await a.http("POST", "/api/admin/restart-alert/cancel");
  });
});
