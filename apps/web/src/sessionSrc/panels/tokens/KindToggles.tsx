// KindToggles.tsx — CHAR / NPC / MON: which kinds of token something is for (a converter, a model sheet). Several may be on.
import { TOKEN_KINDS, type TokenKind } from "@criticaltable/shared";
import { KIND_NAMES } from "./kinds";
import { t } from "../../../i18n/i18n";

const SHORT: Record<TokenKind, string> = { pc: "kinds.shortPc", npc: "kinds.shortNpc", monster: "kinds.shortMonster" };

/** `keepOne`: the last one on can't be turned off. */
export function KindToggles({ on, onChange, keepOne = false, label }: { on: TokenKind[]; onChange: (k: TokenKind[]) => void; keepOne?: boolean; label: string }) {
  return (
    <div className="kind-choice kind-toggles" role="group" aria-label={label}>
      {TOKEN_KINDS.map(k => {
        const yes = on.includes(k);
        return (
          <button key={k} type="button" aria-pressed={yes} className={yes ? "on" : ""} title={KIND_NAMES[k].many} disabled={keepOne && yes && on.length === 1}
                  onClick={() => onChange(yes ? on.filter(x => x !== k) : TOKEN_KINDS.filter(x => x === k || on.includes(x)))}>{t(SHORT[k])}</button>
        );
      })}
    </div>
  );
}
