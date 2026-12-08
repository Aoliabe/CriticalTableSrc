// The STUN/TURN servers handed to browsers for file transfers: coturn's short-lived credentials, or a fixed user.
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { iceServers } from "../src/features/transfers/ice";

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
