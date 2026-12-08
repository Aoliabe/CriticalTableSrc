// mailer.ts — sending email (SMTP_… in apps/server/.env). Without it, the email is shown in the server's window.
// Emails to someone go in their language (users.language; mailTexts.ts); support requests come to us in English.
import nodemailer from "nodemailer";
import type { InviteMail, Mailer, NewsMail, SupportMail } from "./accounts.service";
import { mailText } from "./mailTexts";

/** Where support requests go (SUPPORT_EMAIL in .env changes it). */
export const SUPPORT_EMAIL = "criticaltablevtt@gmail.com";
const supportText = (m: SupportMail) => `From ${m.name} <${m.email}> (user ${m.userId})\n\n${m.text}`;
/** Every newsletter says how to stop it. */
export const newsText = (m: NewsMail, appUrl = process.env.APP_URL ?? "", lang?: string | null) =>
  `${m.text}\n\n--\n${mailText("news.footer", lang)}${appUrl ? `: ${appUrl}/profile.html` : ""}.`;
/** A table's invite link, sent to someone by one who manages it. */
export const inviteMail = (m: InviteMail) => ({
  subject: mailText("invite.subject", m.lang, { from: m.from, table: m.table }),
  text: mailText("invite.text", m.lang, {
    from: m.from, table: m.table, link: m.link, role: mailText(`role.${m.role}`, m.lang),
    expires: m.days ? mailText("invite.expires", m.lang, { n: m.days }) : "",
  }),
});

export function createMailer(env = process.env): Mailer {
  const support = env.SUPPORT_EMAIL || SUPPORT_EMAIL;
  if (!env.SMTP_HOST)
    return {
      async sendReset(to, link) { console.log(`[DEV] Password reset link for ${to}:\n${link}`); },
      async sendSupport(m) { console.log(`[DEV] Support request to ${support}: ${m.topic}\n${supportText(m)}`); },
      async sendNews(to, m, lang) { console.log(`[DEV] Newsletter to ${to}: ${m.subject} (${m.attachments.length} attached)\n${newsText(m, undefined, lang)}`); },
      async sendInvite(to, m) { const { subject, text } = inviteMail(m); console.log(`[DEV] Invite to ${to}: ${subject}\n${text}`); },
    };

  const port = Number(env.SMTP_PORT ?? 587);
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  // a wrong password or host shows in the server's window when it starts, not first when someone needs a reset
  transporter.verify().then(() => console.log(`Email: sending through ${env.SMTP_HOST}`), err => console.error(`Email: ${env.SMTP_HOST} refused (${(err as Error).message})`));
  // On the testers' copy (APP_ENV=homolog) every subject says so, so its mail is never taken for the real site's.
  const tag = env.APP_ENV === "homolog" ? "[HOMOLOG] " : "";
  const send = (mail: Parameters<typeof transporter.sendMail>[0] & { subject: string }) => transporter.sendMail({ ...mail, subject: tag + mail.subject });
  return {
    async sendReset(to, link, lang) {
      await send({ from: env.MAIL_FROM, to, subject: mailText("reset.subject", lang), text: mailText("reset.text", lang, { link }) });
    },
    async sendSupport(m) {
      await send({
        from: env.MAIL_FROM, to: support, replyTo: m.email,
        subject: `[CriticalTable support] ${m.topic}`,
        text: supportText(m),
      });
    },
    async sendNews(to, m, lang) {
      await send({ from: env.MAIL_FROM, to, subject: m.subject, text: newsText(m, env.APP_URL, lang), attachments: m.attachments });
    },
    async sendInvite(to, m) {
      await send({ from: env.MAIL_FROM, to, ...inviteMail(m) });
    },
  };
}
