// cloud.service.ts — linking a cloud account, and using it on its owner's behalf.
import crypto from "crypto";
import { invalid, notFound } from "../../core/errors";
import type { CloudRepository } from "./cloud.repository";
import type { CloudProvider } from "./providers";

const STATE_MS = 10 * 60_000;
const STILL_GOOD_MS = 5 * 60_000;

export function createCloudService({ repo, providers }: { repo: CloudRepository; providers: CloudProvider[] }) {
  const known = new Map(providers.map(p => [p.name, p]));

  // ---- state: random, single-use, tied to the logged-in user
  // popup: started from a table in a window of its own, which closes itself when done
  const pending = new Map<string, { userId: number; provider: string; until: number; popup: boolean }>();
  function newState(userId: number, provider: string, popup: boolean) {
    const s = crypto.randomBytes(24).toString("hex");
    pending.set(s, { userId, provider, until: Date.now() + STATE_MS, popup });
    return s;
  }
  function takeState(s: unknown, provider: string) {
    const e = typeof s === "string" ? pending.get(s) : undefined;
    if (typeof s === "string") pending.delete(s);
    return e && e.provider === provider && e.until > Date.now() ? e : null;
  }
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of pending) if (v.until < now) pending.delete(k);
  }, 60_000).unref();

  function provider(name: string): CloudProvider {
    const p = known.get(name);
    if (!p) throw invalid("Unknown provider");
    return p;
  }

  /** A valid access token of this user, renewed if needed; null if not linked or it can't be renewed. */
  async function accessToken(userId: number, name: string): Promise<string | null> {
    const p = known.get(name);
    const account = p ? await repo.find(userId, name) : null;
    if (!p || !account) return null;
    if (account.expiresAt.getTime() - Date.now() > STILL_GOOD_MS) return account.access;
    if (!account.refresh) return null;
    try {
      const t = await p.refresh(account.refresh);
      await repo.save(userId, name, t);
      return t.access;
    } catch (err) {
      console.error(`refresh ${name}:`, (err as Error).message);
      return null;
    }
  }

  return {
    providers,
    accessToken,

    /** Where to send someone to link their account. */
    start: (userId: number, name: string, popup = false) => provider(name).authorizeUrl(newState(userId, name, popup)),

    /** They're back with a code. `ok` when the account is linked; `popup` when it began in a window of its own. */
    async finish(name: string, state: unknown, code: unknown): Promise<{ ok: boolean; popup: boolean }> {
      const e = takeState(state, name);
      if (!e || typeof code !== "string") return { ok: false, popup: !!e?.popup };
      try {
        await repo.save(e.userId, name, await provider(name).exchange(code));
        return { ok: true, popup: e.popup };
      } catch (err) {
        console.error(`${name} callback:`, (err as Error).message);
        return { ok: false, popup: e.popup };
      }
    },

    async unlink(userId: number, name: string) { await repo.remove(userId, provider(name).name); },

    async isLinked(userId: number, name: string): Promise<boolean> {
      return !!(await repo.find(userId, provider(name).name))?.refresh;
    },

    /** The token for the pages that talk to the provider themselves (file pickers, uploads). */
    async tokenFor(userId: number, name: string): Promise<string> {
      const token = await accessToken(userId, name);
      if (!token) throw notFound("Not linked, or the token could not be refreshed");
      return token;
    },
  };
}
export type CloudService = ReturnType<typeof createCloudService>;
