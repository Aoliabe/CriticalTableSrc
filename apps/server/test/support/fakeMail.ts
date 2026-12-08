// fakeMail.ts — the newsletter, invites and the CyberTipline, kept in lists the tests read. Reset emails still go to the server's window.
import { createMailer } from "../../src/features/accounts/mailer";
import type { InviteMail, Mailer, NewsMail } from "../../src/features/accounts/accounts.service";
import type { CyberTip, TipFacts } from "../../src/features/moderation/ncmec";

export const news: { to: string; mail: NewsMail; lang?: string | null }[] = [];
export const invites: { to: string; mail: InviteMail }[] = [];
const dev = createMailer({});
export const fakeMailer: Mailer = {
  sendReset: dev.sendReset, sendSupport: dev.sendSupport,
  async sendNews(to, mail, lang) { news.push({ to, mail, lang }); },
  async sendInvite(to, mail) { invites.push({ to, mail }); },
};

export const tips: TipFacts[] = [];
export const fakeCyberTip: CyberTip = {
  configured: true, environment: "test",
  async submit(f) { tips.push(f); return `T${tips.length}`; },
};
