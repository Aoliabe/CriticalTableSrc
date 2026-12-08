import type { Token } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { changeToken } from "../../store/actions";
import { mayHide } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t as tr } from "../../../i18n/i18n";

/** Hides a token from the players, or reveals it; `eye`: only the eye. Nothing for those who may not. */
export function HideButton({ token: t, eye }: { token: Token; eye?: boolean }) {
  useTable(s => s.role);
  useTable(s => s.members);                                  // whose it is decides
  if (!mayHide(t)) return null;
  const title = t.hidden ? tr("token.revealPlayers") : tr("token.hideFromPlayers");
  return (
    <ActionButton className={eye ? "turn-eye" : "grey-button btn-compact tc-hide"} title={title} aria-label={`${title}: ${t.name || "token"}`} aria-pressed={!!t.hidden}
                  act={() => changeToken(t.id, { hidden: !t.hidden })}>
      <i className={t.hidden ? "eye shut" : "eye"} />{!eye && (t.hidden ? tr("common.reveal") : tr("token.hide"))}
    </ActionButton>
  );
}
