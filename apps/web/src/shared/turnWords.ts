// turnWords.ts — the turn's parts and costs as the page names them: a turn list's by their option names, the built-in ones in the
// chosen language.
import type { TurnPlan } from "@criticaltable/shared";
import { t } from "../i18n/i18n";

const PART_WORD: Record<string, string> = { move: "effects.turnPart.moves", action: "effects.turnPart.actions", bonus: "effects.turnPart.bonus", reaction: "effects.turnPart.reactions" };
/** A part's name ("Movimentos", "Padrão"). */
export const partName = (plan: TurnPlan, id: string) => (!plan.custom && PART_WORD[id] ? t(PART_WORD[id]!) : id);
/** A cost's name in the roll pop-up ("1 ação", "Completa"). */
export const costName = (plan: TurnPlan, id: string) => (!plan.custom || id === "free" ? t(`chat.cost.${id}`) : id);
/** The pip class of a part on the turn strip: moving, acting, the rest, reacting. */
export function pipKind(plan: TurnPlan, id: string): "m" | "a" | "b" | "r" {
  const p = plan.parts.find(x => x.id === id);
  if (p?.role === "move") return "m";
  if (p?.role === "reaction") return "r";
  const plain = plan.parts.filter(x => !x.role && !x.takes);
  return plain[0]?.id === id ? "a" : "b";
}
