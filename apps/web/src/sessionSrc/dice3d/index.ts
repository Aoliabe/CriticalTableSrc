// 3D dice on the table. Light on purpose: three.js and cannon-es load only when the first 3D roll comes in.
import type { Roll } from "@criticaltable/shared";
import type { DieKind } from "./shapes";
import type { DiceStage } from "./stage";
import type { SkinLook } from "@criticaltable/shared";
import { skinFont, skinImage } from "./skins";

const KINDS: Record<number, DieKind> = { 4: "d4", 6: "d6", 8: "d8", 10: "d10", 12: "d12", 20: "d20" };
const MOST = 30;

/** The dice a roll threw, as 3D dice (a d100 is a tens die and a d10). Fate dice and odd dice aren't shown. */
export function diceOf(r: Roll): { kind: DieKind; value: number }[] {
  const out: { kind: DieKind; value: number }[] = [];
  for (const p of r.parts) {
    if (p.kind !== "dice" || p.fate) continue;
    for (const d of p.rolls) {
      if (p.sides === 100) out.push({ kind: "d100", value: Math.floor((d.value % 100) / 10) * 10 }, { kind: "d10", value: d.value % 10 || 10 });
      else if (KINDS[p.sides]) out.push({ kind: KINDS[p.sides], value: d.value });
    }
  }
  return out.slice(0, MOST);
}

let stage: Promise<DiceStage> | null = null;
function stageOf() {
  stage ??= import("./stage").then(({ DiceStage }) => {
    const host = document.createElement("div");
    host.className = "dice3d-layer";
    // full screen on any page (admin, profile), not only where session.css is loaded
    host.style.cssText = "position:fixed;inset:0;z-index:110;pointer-events:none";
    document.body.appendChild(host);
    const s = new DiceStage(host);
    window.addEventListener("resize", () => s.resize());
    return s;
  });
  return stage;
}

/** Throws a roll's dice in 3D, in that color, with that skin (its picture over the color). */
export async function throw3d(r: Roll, color: string, skin?: SkinLook) {
  const dice = diceOf(r);
  if (!dice.length) return;
  const [s, { themeOf }, img, font] = await Promise.all([stageOf(), import("./stage"), skin ? skinImage(skin.file) : null, skinFont(skin?.font)]);
  const theme = themeOf(color);
  s.play(dice, skin && img ? { ...theme, ink: skin.ink, skin: img, skinAlpha: skin.opacity / 100, skinId: skin.file, glass: skin.glass ?? null, font, inkAlpha: (skin.inkOpacity ?? 100) / 100 } : theme);
}

/** Every kind of die, thrown with a skin (the admin page's "Try"). */
export async function tryDice(skin: SkinLook, color = "#7a1426") {
  const [s, { themeOf }, { DIE_KINDS }, img, font] = await Promise.all([stageOf(), import("./stage"), import("./shapes"), skinImage(skin.file), skinFont(skin.font)]);
  if (img) s.play(DIE_KINDS.map((kind) => ({ kind, value: 1 })), { ...themeOf(color), ink: skin.ink, skin: img, skinAlpha: skin.opacity / 100, skinId: `try-${skin.file}`, glass: skin.glass ?? null, font, inkAlpha: (skin.inkOpacity ?? 100) / 100 });
}
