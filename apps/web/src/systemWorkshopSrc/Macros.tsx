// Macros.tsx — System workshop → Macros: the buttons a table that loads the system shares with everyone who plays there.
import { useState } from "react";
import { MACROS, type MacroDraft, type SystemMacro } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { MacroForm } from "../sessionSrc/panels/chat/MacroForm";
import { Section } from "../sessionSrc/panels/drawer/Section";

export function Macros({ macros, set }: { macros: SystemMacro[]; set: (m: SystemMacro[]) => void }) {
  const t = useT();
  const [open, setOpen] = useState<number | "new" | null>(null);           // its place in the list
  const at = typeof open === "number" ? open : -1;
  const save = ({ shared: _, ...m }: MacroDraft) => {
    const name = m.name.trim();
    if (macros.some((x, i) => i !== at && x.name.toLowerCase() === name.toLowerCase())) throw new Error(t("macros.nameTaken"));
    set(at < 0 ? [...macros, { ...m, name }] : macros.map((x, i) => (i === at ? { ...m, name } : x)));
  };
  const move = (step: number) => {
    const next = [...macros];
    [next[at], next[at + step]] = [next[at + step]!, next[at]!];
    set(next);
    setOpen(at + step);
  };
  return (
    <Section id="shop-macros" title={t("macros.macros")}>
      <small className="drawer-hint">{t("systemShop.macrosHint")}</small>
      <div className="macro-list">
        {macros.map((m, i) => (
          <button key={m.name} type="button" className="macro-button shared" style={m.color ? { borderColor: m.color } : undefined}
                  title={m.lines.join("\n")} aria-label={t("macros.change", { name: m.name })} onClick={() => setOpen(i)}>
            {m.icon && <span aria-hidden="true">{m.icon}</span>}{m.name}
          </button>
        ))}
        <button type="button" className="macro-button macro-tool" disabled={macros.length >= MACROS.shared} onClick={() => setOpen("new")}>+ {t("macros.macro")}</button>
      </div>
      {open !== null && (
        <MacroForm macro={macros[at] ?? null} share="always" save={save} remove={() => set(macros.filter((_, i) => i !== at))}
                   place={{ at, of: macros.length, move }} onClose={() => setOpen(null)} />
      )}
    </Section>
  );
}
