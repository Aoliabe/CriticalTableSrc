// cleanup.ts — deletes chat messages older than CHAT_KEEP_DAYS (from apps/server/.env; default 90, 0 = keep forever).
const EVERY_MS = 6 * 60 * 60 * 1000;
const DEFAULT_DAYS = 90;

/** Runs now and then every 6 hours. The chat table must exist already. */
export function startChatCleanup(repo: { removeOlderThan(days: number): Promise<number> }, raw = process.env.CHAT_KEEP_DAYS) {
  const days = raw === undefined || raw.trim() === "" ? DEFAULT_DAYS : Number(raw);
  if (!Number.isFinite(days) || days < 0) {
    console.warn(`CHAT_KEEP_DAYS="${raw}" isn't a number of days; chat messages will be kept forever.`);
    return;
  }
  if (days === 0) return console.log("Chat: keeping messages forever (CHAT_KEEP_DAYS=0).");

  const run = async () => {
    try {
      const removed = await repo.removeOlderThan(days);
      if (removed) console.log(`Chat: removed ${removed} message(s) older than ${days} days.`);
    } catch (err) {
      console.error("Chat cleanup failed:", err);
    }
  };
  console.log(`Chat: keeping messages for ${days} days.`);
  void run();
  setInterval(run, EVERY_MS).unref();
}
