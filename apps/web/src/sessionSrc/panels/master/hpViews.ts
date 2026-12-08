import type { HpView } from "@criticaltable/shared";
import { t } from "../../../i18n/i18n";

/** What players see of a monster's HP, in words. */
export const HP_VIEW_NAMES: Record<HpView, string> = { numbers: t("common.exactHp"), bars: t("gm.bars"), words: t("gm.conditionWounded"), nothing: t("gm.nothing") };
