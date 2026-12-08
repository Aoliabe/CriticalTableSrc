import type { TokenKind } from "@criticaltable/shared";
import { t } from "../../../i18n/i18n";

export const KIND_NAMES: Record<TokenKind, { one: string; many: string }> = {
  pc: { one: t("token.playerCharacter"), many: t("token.playerCharacters") }, npc: { one: "NPC", many: "NPCs" }, monster: { one: t("token.monster"), many: t("token.monsters") },
};
