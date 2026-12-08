// TurnStrip.tsx — the turn order at the top of the map: the round, and everyone's picture. Click one to go to it.
import { useEffect, useRef } from "react";
import { economyOf, effectText, isUnlimited, leftOf, runsTable, type Spent, type Token, type TurnEconomy } from "@criticaltable/shared";
import { lookAtToken } from "../../engine/tokens/tokens";
import { openCard, pointAt } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { TokenPortrait } from "../tokens/TokenPortrait";
import { TurnButtons } from "./TurnButtons";
import { t as tr } from "../../../i18n/i18n";

export function TurnStrip() {
  const fight = useTable(s => s.fight), tokens = useTable(s => s.tokens), turns = useTable(s => s.system.turns), book = useTable(s => s.system.effects);
  const members = useTable(s => s.members);
  // only players' tokens are counted: the master's monsters and NPCs aren't
  const counted = (t: Token) => turns.mode !== "off" && fight.round > 0 && members.some(m => m.k === t.owner && !runsTable(m.role));
  const order = fight.order.flatMap(f => tokens[f.id] ?? []);
  const now = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const show = () => now.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    show();
    window.addEventListener("resize", show);
    return () => window.removeEventListener("resize", show);
  }, [fight.turn]);
  if (!order.length) return null;

  return (
    <section className="turn-strip" aria-label={tr("adventure.turnOrder")}>
      {fight.round > 0 && <span className="turn-round" title={tr("adventure.round", { round: fight.round })} aria-label={tr("adventure.round", { round: fight.round })}>{fight.round}</span>}
      <div className="turn-faces">
        {order.map(t => (
          <span key={t.id} className="turn-slot">
          <button ref={t.id === fight.turn ? now : undefined} type="button" title={about(t)} aria-label={t.name || tr("common.token")}
                  aria-current={t.id === fight.turn || undefined} className={["turn-face", t.id === fight.turn && "now", t.hidden && "unseen"].filter(Boolean).join(" ")}
                  onClick={() => lookAtToken(t.id)} onDoubleClick={() => openCard(t.id)}
                  onMouseEnter={() => pointAt(t.id)} onMouseLeave={() => pointAt(null)} onFocus={() => pointAt(t.id)} onBlur={() => pointAt(null)}>
            <TokenPortrait token={t} />
          </button>
          {counted(t) && <Pips turns={economyOf(turns, t.effects, book)} spent={fight.spent?.[t.id]} />}
          </span>
        ))}
      </div>
      <TurnButtons back={false} />
    </section>
  );
}

const about = (t: Token) => [t.name || tr("common.token"), ...(t.hidden ? [tr("adventure.hidden")] : []), ...(t.effects ?? []).map(effectText)].join("\n");

/** What a token has left this turn: a dot for each movement, action and reaction, hollow once spent; ∞ for an unlimited one. */
function Pips({ turns, spent }: { turns: TurnEconomy; spent: Spent | undefined }) {
  const left = leftOf(turns, spent);
  const row = (kind: string, of: number, has: number) => isUnlimited(of) ? <i key={kind} className={`turn-pip turn-pip-many ${kind}`}>∞</i>
    : Array.from({ length: of }, (_, i) => <i key={kind + i} className={`turn-pip ${kind}${i < has ? "" : " spent"}`} />);
  const said = tr("turn.left", Object.fromEntries(Object.entries(left).map(([k, n]) => [k, isUnlimited(n) ? "∞" : n])));
  return (
    <span className="turn-pips" title={said} aria-label={said}>
      {row("m", turns.moves, left.moves)}{row("a", turns.actions, left.actions)}{row("b", turns.bonus, left.bonus)}{row("r", turns.reactions, left.reactions)}
    </span>
  );
}
