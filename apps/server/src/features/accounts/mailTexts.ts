// mailTexts.ts — the emails' words, in each language of the site. An account's language (users.language) picks them; none: English.
import { isLanguage, type Language } from "@criticaltable/shared";

type Vars = Record<string, string | number>;
const TEXTS: Record<string, Record<Language, string>> = {
  "reset.subject": { en: "Reset your CriticalTable password", pt: "Troque sua senha do CriticalTable" },
  "reset.text": {
    en: "Use this link to choose a new password (valid for 30 minutes):\n\n{link}\n\nIf you didn't ask for this, ignore this email.",
    pt: "Use este link para escolher uma nova senha (vale por 30 minutos):\n\n{link}\n\nSe você não pediu isso, ignore este e-mail.",
  },
  "news.footer": {
    en: "You get this because you asked for CriticalTable's newsletter. To stop it, untick \"Newsletter\" in your profile's Account tab",
    pt: "Você recebe isto porque pediu as novidades do CriticalTable. Para parar, desmarque \"Novidades por email\" na aba Conta do seu perfil",
  },
  "invite.subject": { en: "{from} invites you to {table} on CriticalTable", pt: "{from} convida você para {table} no CriticalTable" },
  "invite.text": {
    en: "{from} invites you to the table \"{table}\" on CriticalTable, to join as {role}.\n\nOpen this link to come in:\n\n{link}\n\n{expires}If you don't know who this is, ignore this email.",
    pt: "{from} convida você para a mesa \"{table}\" no CriticalTable, para entrar como {role}.\n\nAbra este link para entrar:\n\n{link}\n\n{expires}Se você não sabe quem é, ignore este e-mail.",
  },
  "invite.expires": { en: "The link works for {n} days.\n\n", pt: "O link funciona por {n} dias.\n\n" },
  "role.player": { en: "a player", pt: "jogador" },
  "role.spectator": { en: "a spectator", pt: "espectador" },
  "role.master": { en: "a master", pt: "mestre" },
  "role.admin": { en: "an admin", pt: "administrador" },
};

/** The words of `key` in `lang` (English when it has none), their {names} filled in. */
export function mailText(key: string, lang: unknown, vars: Vars = {}): string {
  const w = TEXTS[key], text = (isLanguage(lang) ? w?.[lang] : undefined) || w?.en || key;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}
