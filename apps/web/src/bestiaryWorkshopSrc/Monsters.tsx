// Monsters.tsx — the bestiary's monsters: found by name or keywords, opened, copied, removed, brought from sheet files.
import { useMemo, useRef, useState } from "react";
import { BESTIARY, findMonsters, type Monster } from "@criticaltable/shared";
import { tn, useT } from "../i18n/i18n";
import { linkPicture } from "../shared/bestiaryFile";
import { ActionButton } from "../ui/ActionButton";
import { InlineNotice } from "../ui/InlineNotice";
import { useAction } from "../ui/useAction";
import { monstersIn, withMore } from "./files";

const PAGE = 100;

/** `open`: into the editor (null: a new one). */
export function Monsters({ monsters, at, open, set }: { monsters: Monster[]; at: Monster | null; open: (m: Monster | null) => void; set: (f: (all: Monster[]) => Monster[]) => void }) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(""), [most, setMost] = useState(PAGE);
  const found = useMemo(() => findMonsters(monsters, query).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [monsters, query]);
  const bring = useAction(async (files: File[]) => {
    const { found: more, failed } = await monstersIn(files), added = withMore(monsters, more);
    set(all => [...all, ...withMore(all, more)]);
    const says = [tn("bestiaryShop.brought", added.length), ...(failed.length ? [t("bestiaryShop.notSheets", { names: failed.join(", ") })] : []), ...(added.length < more.length ? [t("bestiaryShop.full", { n: BESTIARY.monsters })] : [])];
    return { kind: failed.length || added.length < more.length ? "err" : "ok", text: says.join(" "), ms: 0 };
  }, e => e.message);
  return (
    <div className="bestiary-shop-list">
      <div className="workshop-toolbar">
        <button type="button" className="gold-button" onClick={() => open(null)}>{t("bestiaryShop.newOne")}</button>
        <button type="button" className="grey-button" title={t("bestiaryShop.bringHint")} disabled={bring.busy} onClick={() => picker.current?.click()}>{t("bestiaryShop.bring")}</button>
        <input ref={picker} type="file" accept="application/json,.json,.txt" multiple hidden
               onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void bring.run(f); }} />
      </div>
      <InlineNotice notice={bring.notice} />
      <input type="search" className="session-input-text" value={query} placeholder={t("bestiary.search")} aria-label={t("bestiary.search")}
             onChange={e => { setQuery(e.target.value); setMost(PAGE); }} />
      <small className="profile-hint">{tn("bestiaryShop.count", found.length)}</small>
      <ul className="profile-list">
        {found.slice(0, most).map(m => (
          <li key={m.name} className={m === at ? "active" : undefined}>
            {m.token && <img src={linkPicture(m.token)} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
            <button type="button" className="bestiary-shop-name" onClick={() => open(m)}>{m.name}<small>{m.keywords.join(", ")}</small></button>
            <button type="button" className="grey-button" title={t("scene.duplicate")} aria-label={`${t("scene.duplicate")}: ${m.name}`}
                    onClick={() => set(all => { const i = all.indexOf(m); return i < 0 ? all : [...all.slice(0, i + 1), ...withMore(all, [m]), ...all.slice(i + 1)]; })}>⧉</button>
            <ActionButton className="grey-button" title={t("common.remove")} aria-label={`${t("common.remove")}: ${m.name}`}
                          confirm={{ question: t("bestiaryShop.removeAsk"), yes: t("common.remove") }} act={() => set(all => all.filter(x => x !== m))}>×</ActionButton>
          </li>
        ))}
      </ul>
      {found.length > most && <button type="button" className="grey-button" onClick={() => setMost(most + PAGE)}>{t("bestiary.showMore", { n: found.length - most })}</button>}
    </div>
  );
}
