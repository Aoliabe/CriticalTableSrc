// effectText.ts — words and colors an effect shows with, wherever its rules are edited: at a table or in the system workshop.
import { t } from "../i18n/i18n";

/** How long the master's effect lasts: "3 turns", "until the fight ends"… */
export const lastsText = (d: string) => (d === "fight" ? t("effects.untilFight") : d === "scene" ? t("effects.untilScene") : t("effects.lasts", { n: d }));
/** A new glow's color: a lamp's warm yellow. */
export const WARM = "#ffc861";
