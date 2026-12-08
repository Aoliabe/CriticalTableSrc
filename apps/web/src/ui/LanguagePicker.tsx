// LanguagePicker.tsx — each language in its own name; picking one reads the page again in it.
import { LANGS, getLang, setLang, t, type Lang } from "../i18n/i18n";

export function LanguagePicker() {
  return (
    <select className="select-dropdown lang-pick" aria-label={t("account.language")} value={getLang()} onChange={e => setLang(e.target.value as Lang)}>
      {(Object.keys(LANGS) as Lang[]).map(l => <option key={l} value={l} lang={l}>{LANGS[l]}</option>)}
    </select>
  );
}
