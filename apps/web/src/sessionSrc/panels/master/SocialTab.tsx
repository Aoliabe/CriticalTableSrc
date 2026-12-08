// SocialTab.tsx — in the Game master panel: who's at the table; for the owner and admins also who wants to be, invitations and the date.
import { useEffect, useState } from "react";
import { isManager } from "@criticaltable/shared";
import discordIcon from "../../../../assets/discordIcon.png";
import inviteIcon from "../../../../assets/InviteIcon.png";
import membersIcon from "../../../../assets/membersIcon.png";
import scheduleIcon from "../../../../assets/scheduleIcon.png";
import { ActionButton } from "../../../ui/ActionButton";
import { schedule } from "../../store/actions";
import { useTable } from "../../store/useTable";
import { Members } from "../drawer/Members";
import { Section } from "../drawer/Section";
import { DiscordChannel } from "./DiscordChannel";
import { InviteForms } from "./InviteForms";
import { t } from "../../../i18n/i18n";

export function SocialTab() {
  const manages = useTable(s => isManager(s.role)), discord = useTable(s => s.discord?.available);
  return (
    <>
      <Section id="members" title={t("manage.members")} icon={membersIcon}><Members /></Section>
      {manages && <Section id="invite" title={t("manage.inviteButton")} icon={inviteIcon}><InviteForms /></Section>}
      {manages && <Section id="schedule" title={t("gm.schedule")} icon={scheduleIcon}><Schedule /></Section>}
      {manages && discord && <Section id="discord" title={t("gm.discord")} icon={discordIcon}><DiscordChannel /></Section>}
    </>
  );
}

// ------------------------------------------------------------------ the next session
/** "2026-11-22T20:00" in the viewer's own time zone, for <input type="datetime-local">. */
function toLocalInput(v: string | null) {
  if (!v) return "";
  const d = new Date(v), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Schedule() {
  const scheduledAt = useTable(s => s.scheduledAt);
  const [value, setValue] = useState(toLocalInput(scheduledAt));
  useEffect(() => setValue(toLocalInput(scheduledAt)), [scheduledAt]);
  const send = (v: string | null) => async () => { await schedule(v); return { kind: "ok", text: t("common.saved"), ms: 3000 } as const; };
  return (
    <>
      <div className="drawer-form">
        <input type="datetime-local" className="grey-date-time" aria-label={t("gm.nextSessionDateTime")} value={value} onChange={e => setValue(e.target.value)} />
        <ActionButton className="gold-button" act={value ? send(value) : () => ({ kind: "info", text: t("gm.pickDateFirst") })}>{t("gm.save")}</ActionButton>
        <ActionButton className="grey-button" act={() => { setValue(""); return send(null)(); }}>{t("common.clear")}</ActionButton>
      </div>
    </>
  );
}
