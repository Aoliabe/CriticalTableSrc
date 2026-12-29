// grantsDraft.ts — what an entry brings (LibraryAction.grants) as the workshop edits it: each step a list of lines, one sort of
// thing each, held as typed until it's saved (a line half filled in is kept while editing, and left out of the file).
import { PICKS, cleanGrants, type GrantPick, type Grants, type GrantStep } from "@criticaltable/shared";

export const LINES = ["entries", "changes", "set", "add", "check", "pick", "choose"] as const;
export type LineIs = (typeof LINES)[number];
/** `name`: the section (entries), the sheet's entry (set, add) or the choice's title; `text`: names one a line, or the value. */
export type DraftLine = { is: LineIs; name: string; text: string; pick?: DraftPick };
export type DraftPick = { n: string; does: (typeof PICKS)[number]; sort: string; where: string; to: string; repeat: boolean; shared: boolean };
/** `first`: "" always, "first" the entry the character started with, "later" one taken after it. */
export type DraftStep = { level: string; first: "" | "first" | "later"; lines: DraftLine[] };
export type GrantsDraft = { per: string; steps: DraftStep[] };

export const newPick = (): DraftPick => ({ n: "1", does: "entry", sort: "", where: "", to: "", repeat: false, shared: false });
export const newLine = (is: LineIs): DraftLine => ({ is, name: "", text: "", ...(is === "pick" ? { pick: newPick() } : {}) });

const rows = (text: string) => text.split("\n").map(x => x.trim()).filter(Boolean);

export function draftOf(g: Grants | undefined): GrantsDraft {
  return { per: g?.per ?? "", steps: (g?.steps ?? []).map(s => ({
    level: s.level ? String(s.level) : "", first: s.first === undefined ? "" : s.first ? "first" : "later",
    lines: [
      ...Object.entries(s.entries ?? {}).map(([name, list]): DraftLine => ({ is: "entries", name, text: list.join("\n") })),
      ...(s.changes ? [{ is: "changes" as const, name: "", text: s.changes }] : []),
      ...Object.entries(s.set ?? {}).map(([name, text]): DraftLine => ({ is: "set", name, text })),
      ...Object.entries(s.add ?? {}).map(([name, text]): DraftLine => ({ is: "add", name, text })),
      ...(s.check?.length ? [{ is: "check" as const, name: "", text: s.check.join("\n") }] : []),
      ...(s.pick ?? []).map((p): DraftLine => ({ is: "pick", name: p.title, text: (p.from ?? []).join("\n"), pick: {
        n: String(p.n ?? 1), does: p.does ?? "entry", sort: p.sort ?? "", where: Object.entries(p.where ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n"), to: p.to ?? "", repeat: !!p.repeat, shared: !!p.shared } })),
      ...(s.choose?.length ? [{ is: "choose" as const, name: "", text: s.choose.join("\n") }] : []),
    ],
  })) };
}

function stepOf(d: DraftStep): GrantStep {
  const s: GrantStep = {}, of = (is: LineIs) => d.lines.filter(l => l.is === is);
  const named = <T,>(is: LineIs, put: (had: T | undefined, l: DraftLine) => T) => {
    const out: Record<string, T> = {};
    for (const l of of(is)) if (l.name.trim() && l.text.trim()) out[l.name.trim()] = put(out[l.name.trim()], l);
    return Object.keys(out).length ? out : undefined;
  };
  if (Number(d.level) > 1) s.level = Math.round(Number(d.level));
  if (d.first) s.first = d.first === "first";
  const entries = named<string[]>("entries", (had, l) => [...(had ?? []), ...rows(l.text)]), set = named<string>("set", (_, l) => l.text.trim()), add = named<string>("add", (had, l) => [had, l.text.trim()].filter(Boolean).join(", "));
  if (entries) s.entries = entries;
  if (set) s.set = set;
  if (add) s.add = add;
  const all = (is: LineIs) => of(is).flatMap(l => rows(l.text));
  if (all("changes").length) s.changes = all("changes").join("\n");
  if (all("check").length) s.check = all("check");
  if (all("choose").length) s.choose = all("choose");
  const pick = of("pick").map((l): GrantPick => {
    const p = l.pick ?? newPick(), where = rows(p.where).flatMap(x => { const i = x.indexOf(":"); return i > 0 && x.slice(i + 1).trim() ? [[x.slice(0, i).trim(), x.slice(i + 1).trim()]] : []; });
    return { title: l.name, n: Number(p.n) || 1, does: p.does, from: rows(l.text), sort: p.sort, where: Object.fromEntries(where) as Record<string, string>, to: p.to, ...(p.repeat ? { repeat: true as const } : {}), ...(p.shared ? { shared: true as const } : {}) };
  });
  if (pick.length) s.pick = pick;
  return s;
}
/** The draft as the file keeps it: what's incomplete is left out; nothing at all is no grants. */
export const grantsFrom = (d: GrantsDraft | undefined): Grants | undefined => (d ? cleanGrants({ per: d.per, steps: d.steps.map(stepOf) }) : undefined);
