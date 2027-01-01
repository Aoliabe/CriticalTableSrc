// ReadyMade.tsx — on every workshop's shelf, above what people shared: files that already work (docs/examples), to look at, open
// here right away, or copy into your own cloud and edit from there.
import { useState, type ReactNode } from "react";
import { useT } from "../i18n/i18n";
import { EXAMPLES, exampleCredit, readExample, type Example } from "../shared/examples";
import type { JsonKind } from "../shared/library";
import { ActionButton } from "../ui/ActionButton";
import type { Notice } from "../ui/useAction";
import { NO_ORIGIN, type Origin } from "./draft";
import { saveNewJson } from "./files";

type Props<D> = { kind: JsonKind; read: (text: string, name: string) => D; edit: (d: D, origin: Origin) => void; /** none: no such button */ preview?: (d: D, e: Example) => Notice | void; connect: string };
export function ReadyMade<D>(p: Props<D>) {
  const t = useT();
  return (
    <section className="ready-made">
      <h2>{t("workshop.ready")}</h2>
      <p className="profile-hint">{t("workshop.readyHint")}</p>
      <ul className="profile-list">{EXAMPLES[p.kind]?.map(e => <li key={`${e.file} ${e.name}`}><Row {...p} e={e} /></li>)}</ul>
      <p className="profile-hint">{exampleCredit(p.kind)}</p>
      <h2>{t("workshop.shared")}</h2>
    </section>
  );
}

function Row<D>({ e, kind, read, edit, preview, connect }: Props<D> & { e: Example }): ReactNode {
  const t = useT();
  const [copied, setCopied] = useState<{ draft: D; origin: Origin } | null>(null);
  const get = async () => { const text = await readExample(e); return { text, draft: read(text, e.name) }; };
  return (
    <>
      <span className="asset-name">{e.model ? t("workshop.readyBlank") : e.name}</span>
      <span className="asset-meta">{e.system}</span>
      {preview && <ActionButton className="grey-button" act={async () => preview((await get()).draft, e)}>{t("assets.preview")}</ActionButton>}
      {copied ? (
        <span className="inline-confirm">
          <span>{t("workshop.cloned")}</span>
          <button type="button" className="gold-button" autoFocus onClick={() => { edit(copied.draft, copied.origin); setCopied(null); }}>{t("workshop.editNow")}</button>
          <button type="button" className="grey-button" onClick={() => setCopied(null)}>{t("workshop.notNow")}</button>
        </span>
      ) : <>
        <ActionButton className="grey-button" act={async () => edit((await get()).draft, NO_ORIGIN)}>{t("workshop.tryIt")}</ActionButton>
        <ActionButton className="grey-button" act={async () => {
          const { text, draft } = await get(), name = e.model ? `${e.system} - ${e.name}` : kind === "bestiary" ? `${e.name} - ${t("workshop.readyBestiary")}` : e.system ? `${e.name} - ${e.system}` : e.name;
          setCopied({ draft, origin: { assetId: await saveNewJson(name, text, kind, connect), shared: false } });
        }}>{t("assets.clone")}</ActionButton>
      </>}
    </>
  );
}
