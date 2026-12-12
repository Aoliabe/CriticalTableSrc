// The wording table and the code agree: every key the pages ask for is there, in English, and translations keep the {values}.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARD_AUDIENCES, CONDITIONS, I_AM, REPORT_REASONS, ROLES } from "@criticaltable/shared";
import { parseCsv, readTable, slots } from "../src/i18n/table";
import { ENTRY_TYPES, SECTION_BLOCKS } from "../src/workshopSrc/draft";

const src = join(__dirname, "../src");
const csv = readFileSync(join(src, "i18n/wordings.csv"), "utf8");
const words = readTable(csv);

const files = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const code = files(src).map(f => readFileSync(f, "utf8")).join("\n");
/** The static pages: data-t="key", data-t-title="key". */
const pages = readdirSync(join(__dirname, "..")).filter(f => f.endsWith(".html")).map(f => readFileSync(join(__dirname, "..", f), "utf8")).join("\n");

/** Keys put together in the code (`profile.tab.${x}`), so the scan below can't see them. */
const BUILT = [
  ...["sessions", "social", "assets", "characters", "account", "create"].map(x => `profile.tab.${x}`),
  ...["builder", "shelf"].map(x => `workshop.tab.${x}`), ...ENTRY_TYPES.map(x => `workshop.type.${x}`), ...SECTION_BLOCKS.map(x => `workshop.block.${x}`),
  ...["value", "max", "roll", "damage", "threat", "times", "use"].flatMap(x => [`workshop.field.${x}`, `workshop.example.${x}`]),
  ...["connected", "taken", "failed", "denied"].map(x => `profile.way.${x}`),
  ...ROLES.flatMap(r => [`role.${r}`, `role.${r}.title`]),
  ...["owner", "canceled", "banned"].map(x => `manage.status.${x}`),
  ...["private", "friends", "all"].map(x => `assets.share.${x}`),
  ...["bug", "question", "idea", "account", "other"].map(x => `account.topic.${x}`),
  ...REPORT_REASONS.map(x => `report.reason.${x}`),
  "import.importFrom", "import.pickFrom",
  ...["pdf", "image", "video", "audio"].map(x => `files.kind.${x}`),
  ...["All", "Mine", "Shared", "Handouts"].map(x => `notes.show.${x}`),
  ...["saving", "saved", "notSaved"].map(x => `saving.${x}`),
  ...I_AM.map(x => `card.iAm.${x}`), ...CARD_AUDIENCES.map(x => `card.seenBy.${x}`),
  ...CONDITIONS.map(c => `condition.${c.toLowerCase().replace(/ (\w)/g, (_, l: string) => l.toUpperCase())}`),
];

/** The server's code, where the srv.* rows come from. */
const server = [join(__dirname, "../../server/src"), join(__dirname, "../../../packages/shared/src")].flatMap(files).map(f => readFileSync(f, "utf8")).join("\n");
const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");

describe("wordings.csv", () => {
  it("reads quotes, commas inside quotes and semicolon tables", () => {
    expect(parseCsv('key,en\r\na,"x, ""y"""\n')).toEqual([["key", "en"], ["a", 'x, "y"']]);
    expect(readTable("﻿key;en;pt\na;one;\n# title\nb;\"two; three\";dois")).toEqual({ a: { en: "one" }, b: { en: "two; three", pt: "dois" } });
  });

  it("has each key once, each with English", () => {
    const keys = parseCsv(csv).slice(1).map(r => r[0]!.trim()).filter(k => k && !k.startsWith("#"));
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    expect(Object.keys(words).filter(k => !words[k]!.en)).toEqual([]);
  });

  it("has every key the code asks for", () => {
    const asked = [...code.matchAll(/\btr?\(\s*"([^"]+)"/g)].map(m => m[1]!);
    const plural = [...code.matchAll(/\btn\(\s*"([^"]+)"/g)].flatMap(m => [`${m[1]}.one`, `${m[1]}.other`]);
    const html = [...pages.matchAll(/\sdata-t(?:-[\w-]+)?="([^"]+)"/g)].map(m => m[1]!);
    expect([...new Set([...asked, ...plural, ...html, ...BUILT])].filter(k => !words[k])).toEqual([]);
  });

  it("has the server's sentences word for word", () => {
    // a server message that changed needs its srv.* row changed too, or it shows in English
    const gone = Object.entries(words).filter(([k]) => k.startsWith("srv.")).map(([, w]) => w.en!)
      .filter(en => !new RegExp(`["\`]${escape(en).replace(/\\\{\w+\\\}/g, "\\$\\{.+?\\}")}["\`]`).test(server));
    expect(gone).toEqual([]);
  });

  it("keeps the same {values} in every language", () => {
    const off = Object.entries(words).flatMap(([key, w]) =>
      Object.entries(w).filter(([, text]) => slots(text).join() !== slots(w.en!).join()).map(([lang]) => `${key} (${lang})`));
    expect(off).toEqual([]);
  });
});
