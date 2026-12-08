// courier.ts — brings posts to their channel: one after the other, again when Discord asks to wait, and never too many at once.
import type { Hook, Post, Posted } from "./webhooks";

const TRIES = 3;
const WAITING = 50;

export function createCourier(post: (hook: Hook, p: Post) => Promise<Posted>) {
  const queues = new Map<string, { last: Promise<unknown>; waiting: number }>();

  async function deliver(hook: Hook, p: Post): Promise<"ok" | "gone" | "failed"> {
    for (let i = 0; i < TRIES; i++) {
      const r = await post(hook, p);
      if (typeof r === "string") return r;
      if (i < TRIES - 1) await new Promise(ok => setTimeout(ok, r.wait));
    }
    return "failed";
  }

  return (hook: Hook, p: Post): Promise<"ok" | "gone" | "failed"> => {
    const q = queues.get(hook.id) ?? { last: Promise.resolve(), waiting: 0 };
    queues.set(hook.id, q);
    if (q.waiting >= WAITING) return Promise.resolve("failed" as const);
    q.waiting++;
    const mine = q.last.then(() => deliver(hook, p), () => deliver(hook, p)).finally(() => {
      if (--q.waiting === 0) queues.delete(hook.id);
    });
    q.last = mine.catch(() => {});
    return mine;
  };
}
