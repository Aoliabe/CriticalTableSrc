import type { Condition } from "@criticaltable/shared";
import { t } from "../i18n/i18n";

export const CONDITION_COLORS: Record<Condition, string> = {
  "Unhurt": "#43a047", "Hurt": "#9ccc65", "Wounded": "#fdd835", "Badly wounded": "#fb8c00", "Near death": "#e53935", "Down": "#777777",
};

/** The condition in the page's language: "Near death" → condition.nearDeath. */
export const conditionKey = (c: Condition) => `condition.${c.toLowerCase().replace(/ (\w)/g, (_, l: string) => l.toUpperCase())}`;
export const conditionName = (c: Condition) => t(conditionKey(c));
