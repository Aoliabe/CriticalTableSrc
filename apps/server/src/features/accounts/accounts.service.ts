// accounts.service.ts — signing up, logging in, changing your profile, getting a new password.
import bcrypt from "bcrypt";
import crypto from "crypto";
import { NAME_RULE, cleanDisplayName, isLanguage } from "@criticaltable/shared";
import { idOf, textOf } from "../../core/clean";
import { forbidden, invalid, isDuplicate, notFound, unauthorized } from "../../core/errors";
import type { Account, AccountRepository } from "./accounts.repository";

export type SupportMail = { userId: number; name: string; email: string; topic: string; text: string };
/** News for those who asked for it (profile → Account), sent from the admin page. */
export type NewsMail = { subject: string; text: string; attachments: { filename: string; content: Buffer }[] };
/** A table's invite link, emailed by one who manages it; `lang`: the receiver's (their account's, or else the sender's). */
export type InviteMail = { from: string; table: string; link: string; role: string; days: number; lang: string | null };
/** `lang`: the receiver's language (users.language); none: English. */
export type Mailer = {
  sendReset(to: string, link: string, lang?: string | null): Promise<void>; sendSupport(mail: SupportMail): Promise<void>;
  sendNews(to: string, mail: NewsMail, lang?: string | null): Promise<void>;
  sendInvite(to: string, mail: InviteMail): Promise<void>;
};
/** What a banned account is told. */
export const SUSPENDED = "This account is suspended for breaking the Terms of Service";
export const SUPPORT_TOPICS = ["Bug", "Question", "Idea", "Account", "Other"] as const;
const SUPPORT_MAX = 4000, SUPPORT_PER_HOUR = 5;
export type AccountNeeds = {
  repo: AccountRepository; mail: Mailer; appUrl?: string;
  /** all their logins so far don't count anymore */
  endLogins(userId: number, times: number): void;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROUNDS = 10;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

const emailOf = (v: unknown) => {
  const email = textOf(v).trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw invalid("Please enter a valid email");
  return email;
};
const passwordOf = (v: unknown) => {
  const password = textOf(v);
  if (password.length < 8 || Buffer.byteLength(password) > 72)   // bcrypt ignores anything past 72 bytes
    throw invalid("Password must have 8 to 72 characters");
  return password;
};
const nameOf = (v: unknown) => {
  const name = cleanDisplayName(v);
  if (!name) throw invalid(NAME_RULE);
  return name;
};

export function createAccountService({ repo, mail, endLogins, appUrl = process.env.APP_URL }: AccountNeeds) {
  async function setPassword(id: number, password: string) { endLogins(id, await repo.setPassword(id, await bcrypt.hash(password, ROUNDS))); }
  /** Refuses a name or an email that someone else has. */
  async function refuseTaken(a: { displayName?: string; email?: string }, me?: number, nameTaken = "Name already in use") {
    const others = (found: Account | null) => !!found && found.id !== me;
    if (a.displayName && others(await repo.findByName(a.displayName))) throw invalid(nameTaken);
    if (a.email && others(await repo.findByEmail(a.email))) throw invalid("Email already in use");
  }
  /** Two requests may race past the checks: the database has the last word. */
  async function orTaken<T>(write: Promise<T>): Promise<T> {
    try { return await write; }
    catch (err) { throw isDuplicate(err) ? invalid("Name or email already in use") : err; }
  }

  /** Refuses someone who doesn't know the password. */
  async function current(id: number, password: unknown) {
    const account = await repo.find(id);
    if (account && !account.passwordHash) throw forbidden("You have no password yet: set one first");
    if (!account?.passwordHash || !(await bcrypt.compare(textOf(password), account.passwordHash))) throw forbidden("Current password is incorrect");
  }

  const supportSent = new Map<number, number[]>();       // user -> when they last wrote, to stop floods
  return {
    /** Only with the terms of service agreed to, on the form itself. */
    async register(data: Record<string, unknown>) {
      if (data.terms !== true) throw invalid("Agree to the terms of service first");
      const email = emailOf(data.email), password = passwordOf(data.password), displayName = nameOf(data.displayName);
      await refuseTaken({ displayName, email }, undefined, "Display name already in use");
      if (await repo.isBannedEmail(email)) throw forbidden(SUSPENDED);
      const passwordHash = await bcrypt.hash(password, ROUNDS);
      const id = await orTaken(repo.create({ email, displayName, passwordHash, termsAccepted: true }));
      return { id, email, displayName };
    },

    /** The same answer for an unknown email and a wrong password, so emails can't be found out. */
    async login(rawEmail: unknown, rawPassword: unknown): Promise<Account> {
      const email = textOf(rawEmail);
      const account = email ? await repo.findByEmail(email) : null;
      if (!account?.passwordHash || !(await bcrypt.compare(textOf(rawPassword), account.passwordHash)))
        throw unauthorized("Invalid email or password");
      if (account.bannedAt) throw forbidden(SUSPENDED);
      return account;
    },

    async me(id: number): Promise<Account> {
      const account = await repo.find(id);
      if (!account || account.bannedAt) throw unauthorized("Not authenticated");
      return account;
    },

    /** For the admin page: only someone who knows the password opens it. */
    checkPassword: (id: number, password: unknown) => current(id, password),

    /** The newsletter by email: off unless they turn it on. */
    async setNewsletter(id: number, on: unknown) { await repo.update(id, { newsletter: on === true }); },
    /** The site's language they use: their emails from the admin page can go by it. */
    async setLanguage(id: number, lang: unknown) {
      if (!isLanguage(lang)) throw invalid("Unknown language");
      await repo.update(id, { language: lang });
    },

    async displayName(rawId: unknown): Promise<string> {
      const id = idOf(rawId);
      const name = id ? await repo.nameOf(id) : null;
      if (name === null) throw notFound("User not found");
      return name;
    },

    /** What's left empty stays as it is. A new email needs the current password. */
    async update(id: number, data: Record<string, unknown>) {
      const displayName = data.displayName ? nameOf(data.displayName) : undefined;
      if (data.email) await current(id, data.currentPassword);
      const email = data.email ? emailOf(data.email) : undefined;
      await refuseTaken({ displayName, email }, id);
      if (email && await repo.isBannedEmail(email)) throw invalid("That email can't be used");
      await orTaken(repo.update(id, { displayName, email }));
    },

    /** Everyone who's logged in with that account has to log in again. */
    async changePassword(id: number, data: Record<string, unknown>) {
      await current(id, data.currentPassword);
      const password = passwordOf(data.newPassword);
      if (password === textOf(data.currentPassword)) throw invalid("That's the password you have now");
      await setPassword(id, password);
    },

    // ---------------------------------------------------------------- a forgotten password
    /** Sends a link, if there's such an account. */
    async forgot(rawEmail: unknown) {
      const account = await repo.findByEmail(textOf(rawEmail).trim());
      if (!account) return;
      const token = crypto.randomBytes(32).toString("hex");
      await repo.createReset(account.id, sha256(token));
      // fragment (#) keeps the token out of server logs and Referer headers
      await mail.sendReset(account.email, `${appUrl}/reset.html#token=${token}`, account.language);
    },

    // ---------------------------------------------------------------- reaching the team
    async support(id: number, data: { topic?: unknown; text?: unknown }) {
      const topic = SUPPORT_TOPICS.find(t => t === data.topic) ?? "Other";
      const text = textOf(data.text).trim();
      if (!text) throw invalid("Write your message");
      if (text.length > SUPPORT_MAX) throw invalid(`Keep it under ${SUPPORT_MAX} characters`);
      const now = Date.now(), recent = (supportSent.get(id) ?? []).filter(t => now - t < 3_600_000);
      if (recent.length >= SUPPORT_PER_HOUR) throw invalid("You've sent several messages this hour; try again later");
      const account = await repo.find(id);
      if (!account) throw unauthorized("Not authenticated");
      await mail.sendSupport({ userId: id, name: account.displayName, email: account.email, topic, text });
      supportSent.set(id, [...recent, now]);
    },

    async reset(token: unknown, rawPassword: unknown) {
      const password = passwordOf(rawPassword);
      const id = await repo.useReset(sha256(textOf(token)));
      if (!id) throw invalid("This link is invalid or has expired");
      await setPassword(id, password);
    },
  };
}
export type AccountService = ReturnType<typeof createAccountService>;
