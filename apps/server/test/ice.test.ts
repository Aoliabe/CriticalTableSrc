// The STUN/TURN servers handed to browsers for file transfers: coturn's short-lived credentials, or a fixed user.
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetCloudflare, iceFor, iceServers } from "../src/features/transfers/ice";
import { table, useServer, user } from "./support/server";

useServer();

describe("ice servers", () => {
  it("is Google's STUN alone without TURN settings", () => {
    expect(iceServers("a", {})).toEqual([{ urls: ["stun:stun.l.google.com:19302"] }]);
  });

  it("makes coturn credentials from the shared secret", () => {
    const env = { TURN_URLS: "turn:t.example:3478, turns:t.example:5349", TURN_SECRET: "s3cret", TURN_TTL: "3600", STUN_URLS: "" };
    const [turn, ...rest] = iceServers("sock#1", env, 1_000_000);
    expect(rest).toEqual([]);
    expect(turn!.urls).toEqual(["turn:t.example:3478", "turns:t.example:5349"]);
    expect(turn!.username).toBe("4600:sock1");
    expect(turn!.credential).toBe(createHmac("sha1", "s3cret").update("4600:sock1").digest("base64"));
  });

  it("uses a fixed user, and skips TURN with no credentials", () => {
    expect(iceServers("a", { TURN_URLS: "turn:t:3478", TURN_USERNAME: "u", TURN_CREDENTIAL: "p" })[1])
      .toEqual({ urls: ["turn:t:3478"], username: "u", credential: "p" });
    expect(iceServers("a", { TURN_URLS: "turn:t:3478" })).toHaveLength(1);
  });
});

describe("Cloudflare TURN", () => {
  const env = { CF_TURN_KEY_ID: "k1", CF_TURN_KEY_TOKEN: "tok" };
  const answer = { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }] };
  beforeEach(() => forgetCloudflare());

  it("asks Cloudflare once and keeps the credentials for half their life", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, status: 201, json: async () => answer }));
    expect(await iceFor("a", env, 0, fetcher)).toEqual(answer.iceServers);
    await iceFor("b", env, 1000, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/k1/credentials/generate-ice-servers");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body)).toEqual({ ttl: 86400 });
    await iceFor("c", env, 43_200_001, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("falls back on STUN when Cloudflare fails, and asks again next time", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }));
    expect(await iceFor("a", env, 0, bad)).toEqual([{ urls: ["stun:stun.l.google.com:19302"] }]);
    await iceFor("a", env, 1, bad);
    expect(bad).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("asked by a browser", () => {
  it("answers, with or without data before the callback (pages from before 2026-12-22 send none)", async () => {
    const gm = await user("gm"), t = await table(gm);
    await gm.enter(t);
    const ask = (...data: unknown[]) => new Promise<any>((ok, no) => {
      setTimeout(() => no(new Error("no answer")), 3000);
      gm.socket.emit("asset:ice", ...data, ok);
    });
    expect((await ask({})).iceServers.length).toBeGreaterThan(0);
    expect((await ask()).iceServers.length).toBeGreaterThan(0);
  });
});
