// DiscordChannel.tsx — the table's channel in Discord: choosing it there, and what's posted in it.
import type { DiscordSettings } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { ActionButton } from "../../../ui/ActionButton";
import { toast } from "../../../shared/notice";
import { table } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

const POSTS: [keyof DiscordSettings, string][] = [["schedule", t("gm.nextSession")], ["handouts", t("gm.handoutsShownEveryone")], ["rolls", t("common.rolls")], ["chat", t("gm.chatMessages")]];

export function DiscordChannel() {
  const sessionId = useTable(s => s.sessionId), discord = useTable(s => s.discord)!;
  const path = `/api/discord-channel/${sessionId}`;
  if (!discord.channel) return (
    <div className="drawer-actions">
      <button type="button" className="gold-button" onClick={() => chooseChannel(path)}>{t("gm.chooseChannel")}</button>
    </div>
  );
  return (
    <>
      <div className="discord-posts" role="group" aria-label={t("gm.postedThere")}>
        {POSTS.map(([key, label]) => (
          <label key={key}><input type="checkbox" checked={discord.settings[key]} onChange={e => void choose(path, key, e.target.checked)} /> {label}</label>
        ))}
      </div>
      <div className="drawer-actions">
        <a className="gold-button" href={discord.channel} target="_blank" rel="noreferrer">{t("gm.openChannel")}</a>
        <ActionButton className="red-button" confirm={{ question: t("gm.disconnect"), yes: t("account.disconnect") }} act={async () => { await api.delete(path); }}>{t("account.disconnect")}</ActionButton>
      </div>
    </>
  );
}

async function choose(path: string, key: keyof DiscordSettings, on: boolean) {
  const set = (v: boolean) => table.setState(s => ({ discord: s.discord && { ...s.discord, settings: { ...s.discord.settings, [key]: v } } }));
  set(on);
  try { await api.patch(path, { [key]: on }); }
  catch (err) { set(!on); toast((err as Error).message, "err"); }
}

/** In a window of its own, so the table stays. */
function chooseChannel(path: string) {
  const w = 520, h = 760;
  window.open(`${path}/start`, "discord", `popup,width=${w},height=${h},left=${Math.max(0, screenX + (outerWidth - w) / 2)},top=${Math.max(0, screenY + (outerHeight - h) / 2)}`);
}
