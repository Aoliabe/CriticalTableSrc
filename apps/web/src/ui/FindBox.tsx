// FindBox.tsx — a box on top of a long list that keeps only the rows whose name has what's typed (case and accents aside).
import { t } from "../i18n/i18n";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** Whether `name` has `typed` in it; nothing typed: every name. */
export const nameHas = (name: string, typed: string) => !typed.trim() || plain(name).includes(plain(typed));

export function FindBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input type="search" className="session-input-text list-find" placeholder={t("lists.findByName")} aria-label={t("lists.findByName")}
           value={value} onChange={e => onChange(e.target.value)} />
  );
}
