// WelcomeTutorial.tsx — a new account's first look at its profile (profile.html?welcome=1, from signing up; not from a table's invite)
// offers the tutorial. Either answer puts it away for good.
import { useState } from "react";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { useLoad } from "../../ui/useLoad";
import { playTutorial } from "./SessionsPanel";

const welcomed = () => new URLSearchParams(location.search).has("welcome");

export function WelcomeTutorial() {
  const t = useT();
  const [open, setOpen] = useState(welcomed);
  const { data } = useLoad(async () => (welcomed() ? api.get<{ available: boolean }>("/api/tutorial/available") : { available: false }), []);
  if (!open || !data?.available) return null;
  const forget = () => history.replaceState(null, "", location.pathname + location.hash);
  const no = () => { forget(); setOpen(false); };
  return (
    <div className="welcome-tutorial" role="dialog" aria-labelledby="welcomeTitle">
      <h2 id="welcomeTitle">{t("welcome.title")}</h2>
      <p>{t("welcome.offer")}</p>
      <div className="welcome-actions">
        <ActionButton className="gold-button" act={async () => { forget(); await playTutorial(); }}>{t("sessions.tutorial")}</ActionButton>
        <button type="button" className="grey-button" onClick={no}>{t("welcome.noThanks")}</button>
      </div>
    </div>
  );
}
