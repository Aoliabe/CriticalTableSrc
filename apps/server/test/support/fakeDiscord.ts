// fakeDiscord.ts — in place of Discord: the code it sends people back with says who they are, or which channel they chose; what's
// posted is kept.
import type { SignIn } from "../../src/features/accounts/signIn";
import type { Hook, Post, Posted, Webhooks } from "../../src/features/discord/webhooks";
import { fakeGoogle } from "./fakeGoogle";

export const fakeDiscord: SignIn = {
  ...fakeGoogle,
  authorizeUrl: ({ state }) => `https://discord.test/login?${new URLSearchParams({ state })}`,
};

export type Kept = { channel: string; post: Omit<Post, "file"> & { file?: { name: string; type: string; size: number } } };
export const fakeHooks = {
  posts: [] as Kept[],
  removed: [] as string[],
  /** what Discord answers next, by channel */
  answers: new Map<string, Posted[]>(),
};

let n = 0;
export const fakeWebhooks: Webhooks = {
  available: true,
  authorizeUrl: state => `https://discord.test/channel?${new URLSearchParams({ state })}`,
  async connect(code): Promise<Hook> {
    if (!/^\d+$/.test(code)) throw new Error("invalid_grant");
    return { id: String(1000 + n++), token: "very-secret", guild: "77", channel: code };
  },
  async post(hook, { file, ...post }) {
    const answer = fakeHooks.answers.get(hook.channel)?.shift() ?? "ok";
    if (answer === "ok") fakeHooks.posts.push({ channel: hook.channel, post: { ...post, ...(file ? { file: { name: file.name, type: file.type, size: file.bytes.length } } : {}) } });
    return answer;
  },
  async remove(hook) { fakeHooks.removed.push(hook.id); },
};
