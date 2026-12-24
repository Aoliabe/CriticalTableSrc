// messages.ts — how what happens at a table looks in Discord.
import { shownTotal, youtubeOf, type ChatMessage, type Handout, type Roll } from "@criticaltable/shared";
import type { Embed, Post } from "./webhooks";

const GOLD = 0xa67c00;
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** As it was written: nothing in it formats, links or mentions. */
export const plain = (s: string) => s.replace(/[\\*_~`|>#[\]()<@:]/g, c => `\\${c}`);

/** The table posts under its own name; Discord doesn't take every name. */
const nameOf = (table: string) => {
  const name = table.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
  return name && !/discord|clyde|^(everyone|here)$|[@#:]|```/i.test(name) ? { username: name } : {};
};
export const postOf = (table: string, embeds: Embed[], more: Partial<Post> = {}): Post =>
  ({ ...nameOf(table), embeds: embeds.map(e => ({ color: GOLD, ...e })), ...more });

/** In each reader's own time. */
const when = (d: Date) => { const t = Math.floor(d.getTime() / 1000); return `<t:${t}:F> (<t:${t}:R>)`; };

export const scheduled = (table: string, d: Date) => postOf(table, [{ title: "Next session", description: when(d) }]);

export function invitation(table: string, url: string, role: string, next: Date | null) {
  const call = role === "spectator" ? "Watch the game" : "Join the game";
  return postOf(table, [{ title: plain(cut(table, 120)), description: [`**[${call}](${url})**`, ...(next ? [`Next session: ${when(next)}`] : [])].join("\n\n") }]);
}

function dice(r: Roll): string {
  const face = (v: number, fate?: true) => (fate ? (v > 0 ? "+" : v < 0 ? "−" : "0") : String(v));
  const part = (p: Roll["parts"][number]) =>
    p.kind === "dice" ? `${p.count}d${p.fate ? "F" : p.sides}${p.keep ?? ""} (${p.rolls.map(d => (d.kept ? face(d.value, p.fate) : `~~${face(d.value, p.fate)}~~`) + (d.extra ? "!" : "")).join(", ")})` : String(p.value);
  if (r.math) return r.parts.map(part).join(" · ");
  return r.parts.map((p, i) => (p.sign < 0 ? (i ? " − " : "−") : i ? " + " : "") + part(p)).join("");
}
function total(r: Roll): string {
  if (!r.goal) return String(shownTotal(r));
  return r.goal.each ? `${r.total} ${r.total === 1 ? "success" : "successes"}` : `${r.total}: ${r.goal.passed ? "success" : "failure"}`;
}
export const rolled = (m: ChatMessage): Embed => ({
  author: { name: cut(m.name || "Someone", 100) },
  description: cut([`**${total(m.result!)}**${m.result!.label ? `  ${plain(m.result!.label)}` : ""}`, dice(m.result!)].join("\n"), 1500),
});

/** A chat message, as it was written: its @names don't mention anyone in Discord. */
export const message = (m: ChatMessage): Embed => ({ author: { name: cut(m.name || "Someone", 100) }, description: cut(plain(m.body), 1500) });

export function handout(table: string, h: Handout, file: Post["file"] | null) {
  const picture = file?.type.startsWith("image/"), video = youtubeOf(h.asset);
  const says = [h.text && cut(plain(cut(h.text, 2000)), 3900), video && `https://youtu.be/${video}`].filter(Boolean).join("\n\n");
  return postOf(table, [{
    ...(h.title ? { title: plain(cut(h.title, 120)) } : {}), ...(says ? { description: says } : {}),
    ...(picture ? { image: { url: `attachment://${file!.name}` } } : {}),
  }], file ? { file } : {});
}
