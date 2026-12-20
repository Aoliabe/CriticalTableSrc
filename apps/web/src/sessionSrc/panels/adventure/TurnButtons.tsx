import { canRunFight } from "@criticaltable/shared";
import { ActionButton } from "../../../ui/ActionButton";
import { backTurn, nextTurn } from "../../store/actions";
import { mayEdit } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

/** Begin, back and next for who runs the table (owner, admin, master); "End turn" for a player on their own token's turn. */
export function TurnButtons({ back = true }: { back?: boolean }) {
  const turn = useTable(s => s.fight.turn);
  const runs = canRunFight(useTable(s => s.role));
  const mine = useTable(s => { const now = s.fight.turn ? s.tokens[s.fight.turn] : undefined; return !!now && mayEdit(now); });
  if (!runs) return mine && turn ? <ActionButton className="gold-button btn-compact turn-next" act={() => nextTurn(turn)}>{t("adventure.endTurn")}</ActionButton> : null;
  return (
    <>
      {back && turn && <ActionButton className="grey-button btn-compact" title={t("adventure.backTurnBefore")} act={() => backTurn(turn)}>{t("report.back")}</ActionButton>}
      <ActionButton className="gold-button btn-compact turn-next" act={() => nextTurn(turn)}>{!turn ? t("adventure.begin") : t("list.next")}</ActionButton>
    </>
  );
}
