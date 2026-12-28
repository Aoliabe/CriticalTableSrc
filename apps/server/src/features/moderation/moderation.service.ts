// moderation.service.ts — people report assets they see; admins review the reports, take assets down, ban by email, send
// child abuse material on to NCMEC, and send the newsletter. Everything an admin does is logged.
import { CHILD_ABUSE, REPORT_DETAILS_MAX, REPORT_REASONS, isLanguage } from "@criticaltable/shared";
import { idOf, oneLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound, upstream } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { ModerationRepository, Report } from "./moderation.repository";
import type { CyberTip, TipFacts } from "./ncmec";
import { tipText } from "./ncmec";

export type NewsAttachment = { filename: string; content: Buffer };
export type ModerationNeeds = {
  repo: ModerationRepository;
  /** the asset, if that person may see it */
  visible(assetId: number, userId: number): Promise<{ owner: number } | null>;
  /** refuses a wrong password */
  checkPassword(userId: number, password: unknown): Promise<void>;
  /** all their logins so far don't count anymore */
  endLogins(userId: number, times: number): void;
  sendNews(to: string, mail: { subject: string; text: string; attachments: NewsAttachment[] }, lang?: string | null): Promise<void>;
  cybertip: CyberTip;
  appUrl?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STATUSES: Report["status"][] = ["open", "dismissed", "actioned"];
const NEWS_MAX = 20_000, ATTACH_MAX = 3 * 1024 * 1024;

const emailOf = (v: unknown) => {
  const email = textOf(v).trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw invalid("Please enter a valid email");
  return email;
};
const noteOf = (v: unknown) => oneLine(v, 500);

export function createModerationService({ repo, visible, checkPassword, endLogins, sendNews, cybertip, appUrl = process.env.APP_URL ?? "" }: ModerationNeeds) {
  async function reportOf(rawId: unknown): Promise<Report> {
    const id = idOf(rawId), r = id ? await repo.report(id) : null;
    if (!r) throw notFound("Report not found");
    return r;
  }
  const factsOf = (r: Report): TipFacts => ({
    reportId: r.id, reportedAt: new Date(r.createdAt), takenDownAt: r.takenDownAt ? new Date(r.takenDownAt) : null,
    provider: r.provider, link: r.link, title: r.title, type: r.type, details: r.details, appUrl,
    owner: { id: r.ownerId, name: r.ownerName, email: r.ownerEmail, banned: r.ownerBanned },
  });

  async function ban(adminId: number, rawEmail: unknown, rawReason: unknown) {
    const email = emailOf(rawEmail), reason = noteOf(rawReason);
    if (email === await repo.emailOf(adminId)) throw invalid("You can't ban yourself");
    const account = await repo.ban(email, reason, adminId);
    if (account) endLogins(account.id, account.times);
    await repo.log(adminId, "ban", email, reason);
    return { account: !!account };
  }

  return {
    // ---------------------------------------------------------------- anyone with an account
    /** A report of something they can see and isn't theirs. Reporting it again changes nothing. */
    async report(userId: number, data: Record<string, unknown>) {
      const assetId = idOf(data.assetId), reason = REPORT_REASONS.find(r => r === data.reason);
      if (!assetId || !reason) throw invalid("Choose why you're reporting it");
      const seen = await visible(assetId, userId);
      if (!seen || seen.owner === userId) throw notFound("Asset not found");
      const asset = await repo.reported(assetId);
      if (!asset) throw notFound("Asset not found");
      const details = textOf(data.details).trim().slice(0, REPORT_DETAILS_MAX);
      await repo.addReport({ asset, reporterId: userId, reason, details });
    },

    // ---------------------------------------------------------------- admins
    isAdmin: (userId: number) => repo.isAdmin(userId),
    async unlock(userId: number, password: unknown) {
      await checkPassword(userId, password);
      await repo.log(userId, "unlock", String(userId));
    },

    async reports(rawStatus: unknown) {
      const status = STATUSES.find(s => s === rawStatus) ?? "open";
      return { reports: await repo.reports(status), cybertip: { configured: cybertip.configured, environment: cybertip.environment } };
    },
    /** Where to fetch the reported file from, even after it was taken down. */
    async file(rawId: unknown): Promise<StoredFile> {
      const r = await reportOf(rawId);
      return { owner: r.ownerId ?? 0, provider: r.provider, link: r.link };
    },

    async dismiss(adminId: number, rawId: unknown, note: unknown) {
      const r = await reportOf(rawId);
      await repo.handle(r.id, "dismissed", adminId);
      await repo.log(adminId, "dismiss", `report ${r.id}`, noteOf(note));
    },
    /** Nobody sees the asset anymore, and every open report of it is done. With `ban`, its owner is banned too. */
    async takeDown(adminId: number, rawId: unknown, data: { note?: unknown; ban?: unknown }) {
      const r = await reportOf(rawId), note = noteOf(data.note) || r.reason;
      if (!r.assetId) throw notFound("The asset is gone already");
      await repo.takeDown(r.assetId, note);
      await repo.handle(r.id, "actioned", adminId);
      await repo.handleAsset(r.assetId, "actioned", adminId);
      await repo.log(adminId, "takedown", `asset ${r.assetId} (report ${r.id})`, note);
      if (data.ban === true) await ban(adminId, r.ownerEmail, note);
    },
    async restore(adminId: number, rawId: unknown) {
      const r = await reportOf(rawId);
      if (!r.assetId) throw notFound("The asset is gone");
      await repo.restore(r.assetId);
      await repo.log(adminId, "restore", `asset ${r.assetId} (report ${r.id})`);
    },

    /** The other items with the reported file, for the admin to decide on each. */
    async copies(rawId: unknown) {
      const r = await reportOf(rawId);
      return { copies: await repo.copies({ id: r.assetId, provider: r.provider, link: r.link }) };
    },
    async copyFile(rawId: unknown, rawAsset: unknown): Promise<StoredFile> {
      const id = idOf(rawAsset), it = (await this.copies(rawId)).copies.find(c => c.id === id);
      if (!it) throw notFound("Asset not found");
      return { owner: it.ownerId, provider: it.provider, link: it.link };
    },
    /** Takes down those of the list that were chosen; how many. */
    async takeDownCopies(adminId: number, rawId: unknown, data: { ids?: unknown; note?: unknown }) {
      const r = await reportOf(rawId), note = noteOf(data.note) || r.takedownReason || r.reason;
      const ids = new Set(Array.isArray(data.ids) ? data.ids.map(idOf) : []);
      const chosen = (await repo.copies({ id: r.assetId, provider: r.provider, link: r.link })).filter(c => ids.has(c.id) && !c.takenDown);
      if (!chosen.length) throw invalid("Choose which to take down");
      for (const c of chosen) {
        await repo.takeDown(c.id, note);
        await repo.handleAsset(c.id, "actioned", adminId);
        await repo.log(adminId, "takedown", `asset ${c.id} of ${c.ownerEmail} (same file as report ${r.id})`, note);
      }
      return { taken: chosen.length };
    },

    ban,
    async unban(adminId: number, rawEmail: unknown) {
      const email = emailOf(rawEmail);
      if (!(await repo.unban(email))) throw notFound("That email isn't banned");
      await repo.log(adminId, "unban", email);
    },
    bans: () => repo.bans(),
    actions: () => repo.actions(),

    // ---------------------------------------------------------------- NCMEC
    /** What would be sent, as words to paste into the CyberTipline's own form. */
    async cybertipText(rawId: unknown) {
      const r = await reportOf(rawId);
      if (r.reason !== CHILD_ABUSE) throw invalid("Only reports of child sexual abuse go to the CyberTipline");
      return { text: tipText(factsOf(r)), sent: r.ncmecReportId, configured: cybertip.configured, environment: cybertip.environment };
    },
    async sendCybertip(adminId: number, rawId: unknown) {
      const r = await reportOf(rawId);
      if (r.reason !== CHILD_ABUSE) throw invalid("Only reports of child sexual abuse go to the CyberTipline");
      if (r.ncmecReportId) throw invalid(`Sent already: CyberTipline report ${r.ncmecReportId}`);
      if (!cybertip.configured) throw forbidden("The CyberTipline isn't set up: copy the text into https://report.cybertip.org/");
      let id: string;
      try { id = await cybertip.submit(factsOf(r)); }
      catch (err) { console.error("CyberTipline:", (err as Error).message); throw upstream(`The CyberTipline refused it: ${(err as Error).message}`); }
      await repo.sentToNcmec(r.id, id);
      await repo.log(adminId, "cybertip", `report ${r.id}`, `${cybertip.environment} ${id}`);
      return { id };
    },

    // ---------------------------------------------------------------- the newsletter
    /** To everyone who asked for it (with `language`, only those who use the site in it), or with `testTo` only to that address. */
    async newsletter(adminId: number, data: Record<string, any>) {
      const subject = oneLine(data.subject, 200), text = textOf(data.text).trim();
      if (!subject || !text) throw invalid("Write a subject and a message");
      if (text.length > NEWS_MAX) throw invalid(`Keep it under ${NEWS_MAX} characters`);
      const attachments: NewsAttachment[] = (Array.isArray(data.attachments) ? data.attachments : []).slice(0, 3).map((a: any) => ({
        filename: oneLine(a?.filename, 120) || "attachment", content: Buffer.from(textOf(a?.content), "base64"),
      }));
      if (attachments.reduce((n, a) => n + a.content.length, 0) > ATTACH_MAX) throw invalid("Attachments may have 3 MB in all");
      if (data.language != null && data.language !== "" && !isLanguage(data.language)) throw invalid("Unknown language");
      const language = isLanguage(data.language) ? data.language : null;
      const to = data.testTo ? [emailOf(data.testTo)] : await repo.subscribers(language);
      let sent = 0;
      for (const address of to) {
        try { await sendNews(address, { subject, text, attachments }, language); sent++; }
        catch (err) { console.error(`newsletter to ${address}:`, (err as Error).message); }
      }
      await repo.log(adminId, data.testTo ? "newsletter-test" : "newsletter", data.testTo ? to[0]! : `${sent} of ${to.length}${language ? ` (${language})` : ""}`, subject);
      if (to.length && !sent) throw upstream("The email couldn't be sent");
      return { sent, of: to.length };
    },
  };
}
export type ModerationService = ReturnType<typeof createModerationService>;
