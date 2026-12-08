// KindField.tsx — what a token is, for those who run the table; a player character may be controlled by one of the players.
import { TOKEN_KINDS, runsTable, type TokenKind } from "@criticaltable/shared";
import { useTable } from "../../store/useTable";
import { KIND_NAMES } from "./kinds";
import { t } from "../../../i18n/i18n";

type Props = {
  kind: TokenKind;
  onKind: (k: TokenKind) => void;
  /** who controls it */
  owner: string;
  onOwner: (key: string) => void;
};

export function KindField({ kind, onKind, owner, onOwner }: Props) {
  const myKey = useTable(s => s.myKey), players = useTable(s => s.members).filter(m => m.role === "player"), mine = useTable(s => s.members).find(m => m.k === owner && runsTable(m.role));
  return (
    <div className="kind-field">
      <div className="kind-choice" role="radiogroup" aria-label={t("token.what")}>
        {TOKEN_KINDS.map(k => (
          <button key={k} type="button" role="radio" aria-checked={k === kind} className={k === kind ? "on" : ""} onClick={() => { if (k !== kind) onKind(k); }}>{KIND_NAMES[k].one}</button>
        ))}
      </div>
      {kind === "pc" && (
        <label>{t("token.controlledBy")} <select className="select-dropdown" aria-label={t("token.controlledBy")} value={owner || myKey} onChange={e => onOwner(e.target.value)}>
          {!mine && owner && owner !== myKey && !players.some(p => p.k === owner) && <option value={owner}>{t("common.someoneWhoLeft")}</option>}
          <option value={mine ? owner : myKey}>{mine && owner !== myKey ? mine.name : t("token.you")}</option>
          {players.map(p => <option key={p.k} value={p.k}>{p.name}</option>)}
        </select></label>
      )}
    </div>
  );
}
