// Linking a cloud account: a link begun at a table (in a window of its own) is told apart, so that window can close itself.
import { describe, expect, it } from "vitest";
import { createCloudService } from "../src/features/cloud/cloud.service";
import type { CloudProvider } from "../src/features/cloud/providers";

function service() {
  const saved: number[] = [];
  const provider = {
    name: "google",
    callbackPath: "/auth/google/callback",
    authorizeUrl: (state: string) => `https://example.test/auth?state=${state}`,
    exchange: async () => ({ access: "a", refresh: "r", expiresInSec: 3600 }),
  } as unknown as CloudProvider;
  const repo = { save: async (userId: number) => void saved.push(userId) } as any;
  return { cloud: createCloudService({ repo, providers: [provider] }), saved };
}
const stateOf = (url: string) => new URL(url).searchParams.get("state");

describe("cloud linking", () => {
  it("says whether the link began in a window of its own", async () => {
    const { cloud, saved } = service();
    expect(await cloud.finish("google", stateOf(cloud.start(7, "google", true)), "code")).toEqual({ ok: true, popup: true });
    expect(await cloud.finish("google", stateOf(cloud.start(8, "google")), "code")).toEqual({ ok: true, popup: false });
    expect(saved).toEqual([7, 8]);
  });

  it("refuses a state used twice or unknown", async () => {
    const { cloud } = service();
    const s = stateOf(cloud.start(7, "google", true));
    await cloud.finish("google", s, "code");
    expect(await cloud.finish("google", s, "code")).toEqual({ ok: false, popup: false });
    expect(await cloud.finish("google", "nope", "code")).toEqual({ ok: false, popup: false });
  });
});
