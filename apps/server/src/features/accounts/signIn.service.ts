// signIn.service.ts — logging in with Google or Discord. Someone new only chooses a name. An account that already has that email is only
// connected once its password is given: we never checked whose address it was.
import bcrypt from "bcrypt";
import crypto from "crypto";
import { NAME_RULE, cleanDisplayName } from "@criticaltable/shared";
import { forbidden, gone, invalid, isDuplicate, tooMany } from "../../core/errors";
import { textOf } from "../../core/clean";
import type { Account, AccountRepository } from "./accounts.repository";
import { SUSPENDED } from "./accounts.service";
import { WAYS, type OutsideIdentity, type SignIn, type Way } from "./signIn";

const TICKET_MS = 15 * 60_000;
const TRIES = 5;

/** One attempt to log in, held by one browser. */
type Ticket = {
  state: string | null; nonce: string; verifier: string; until: number;
  next: string; remember: boolean;
  /** an account that's logged in, to connect it */
  connect: number | null;
  who: OutsideIdentity | null;
  tries: number;
};
export type LoggedIn = { id: number; remember: boolean };
/** Where they are now, and whom to log in. */
export type Outcome = {
  page: "in" | "new" | "link" | "failed" | "denied" | "unverified" | "connected" | "taken" | "suspended"; connect: boolean; next: string; login?: LoggedIn;
};

const random = () => crypto.randomBytes(32).toString("base64url");
const challengeOf = (verifier: string) => crypto.createHash("sha256").update(verifier).digest("base64url");

export function createSignInService({ repo, way, outside }: { repo: AccountRepository; way: Way; outside: SignIn }) {
  const { label, field } = WAYS[way], again = `That took too long. Continue with ${label} again.`;
  const tickets = new Map<string, Ticket>();
  setInterval(() => {
    for (const [k, t] of tickets) if (t.until < Date.now()) tickets.delete(k);
  }, 60_000).unref();

  const open = (id: unknown): Ticket | null => {
    const t = tickets.get(textOf(id));
    return t && t.until > Date.now() ? t : null;
  };
  /** Someone they vouched for, who isn't in yet. */
  function waiting(id: unknown): { t: Ticket; who: OutsideIdentity } {
    const t = open(id);
    if (!t?.who || t.connect !== null) throw gone(again);
    return { t, who: t.who };
  }
  const taken = (found: Account | null) => invalid(found?.[field] ? `That email is already connected with another ${label} account` : "Email already in use");

  return {
    way, available: outside.available,

    /** `ticket`: for that browser's cookie. */
    start(a: { next: unknown; remember: boolean; connect: number | null }): { url: string; ticket: string } {
      const ticket = random(), t: Ticket = {
        state: random(), nonce: random(), verifier: random(), until: Date.now() + TICKET_MS,
        next: textOf(a.next).slice(0, 300), remember: a.remember, connect: a.connect, who: null, tries: 0,
      };
      tickets.set(ticket, t);
      return { ticket, url: outside.authorizeUrl({ state: t.state!, nonce: t.nonce, challenge: challengeOf(t.verifier) }) };
    },

    /** They're back. `me`: who is logged in on that browser. */
    async finish(ticket: unknown, state: unknown, code: unknown, me: number | null): Promise<Outcome> {
      const t = open(ticket);
      if (!t || !t.state || t.state !== state) return { page: "failed", connect: !!t?.connect, next: t?.next ?? "" };
      t.state = null;                                           // an answer is used once
      const out = (page: Outcome["page"], login?: LoggedIn): Outcome => {
        if (page !== "new" && page !== "link") tickets.delete(textOf(ticket));
        return { page, connect: t.connect !== null, next: t.next, login };
      };
      if (!textOf(code)) return out("denied");
      let who: OutsideIdentity;
      try { who = await outside.who({ code: textOf(code), nonce: t.nonce, verifier: t.verifier }); }
      catch (err) { console.error(`${label} login:`, (err as Error).message); return out("failed"); }

      const known = await repo.findBy(field, who.id);
      if (t.connect !== null) {
        if (me !== t.connect) return out("failed");
        if (known && known.id !== me) return out("taken");
        await repo.update(me, { [field]: who.id });
        return out("connected");
      }
      if (known) return known.bannedAt ? out("suspended") : out("in", { id: known.id, remember: t.remember });
      if (!who.verified || !who.email) return out("unverified");
      if (await repo.isBannedEmail(who.email)) return out("suspended");
      t.who = who;
      return out(await repo.findByEmail(who.email) ? "link" : "new");
    },

    /** What's still missing. */
    async pending(ticket: unknown): Promise<{ page: "new" | "link"; email: string; name: string; /** the account with that email has a password */ password: boolean }> {
      const { who } = waiting(ticket), same = await repo.findByEmail(who.email);
      return { page: same ? "link" : "new", password: !!same?.passwordHash, email: who.email, name: cleanDisplayName(who.name.slice(0, 30)) ?? "" };
    },

    /** A new account, with the name they chose and no password. */
    async join(ticket: unknown, rawName: unknown): Promise<LoggedIn> {
      const { t, who } = waiting(ticket), displayName = cleanDisplayName(rawName);
      if (!displayName) throw invalid(NAME_RULE);
      if (await repo.findByName(displayName)) throw invalid("Display name already in use");
      const same = await repo.findByEmail(who.email);
      if (same) throw taken(same);
      if (await repo.isBannedEmail(who.email)) throw forbidden(SUSPENDED);
      try {
        const id = await repo.create({ email: who.email, displayName, passwordHash: null, [field]: who.id });
        tickets.delete(textOf(ticket));
        return { id, remember: t.remember };
      } catch (err) { throw isDuplicate(err) ? invalid("Name or email already in use") : err; }
    },

    /** Connects the account with that email, for whoever knows its password. */
    async link(ticket: unknown, password: unknown): Promise<LoggedIn> {
      const { t, who } = waiting(ticket), account = await repo.findByEmail(who.email);
      if (!account) throw gone(`That account is gone. Continue with ${label} again.`);
      if (account[field]) throw taken(account);
      if (++t.tries > TRIES) { tickets.delete(textOf(ticket)); throw tooMany(`Too many attempts. Continue with ${label} again.`); }
      if (!account.passwordHash || !(await bcrypt.compare(textOf(password), account.passwordHash))) throw forbidden("That's not the password");
      if (account.bannedAt) throw forbidden(SUSPENDED);

      await repo.update(account.id, { [field]: who.id });
      tickets.delete(textOf(ticket));
      return { id: account.id, remember: t.remember };
    },

    async status(id: number) {
      const a = await repo.find(id);
      return { available: outside.available, connected: !!a?.[field], password: !!a?.passwordHash };
    },
    async disconnect(id: number) {
      const a = await repo.find(id);
      if (a?.[field] && !a.passwordHash && !Object.values(WAYS).some(w => w.field !== field && a[w.field])) throw invalid("You'd have no way in: set a password first, with “Forgot your password?” on the login page");
      await repo.update(id, { [field]: null });
    },
  };
}
export type SignInService = ReturnType<typeof createSignInService>;
