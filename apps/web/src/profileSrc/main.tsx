import { t } from "../i18n/i18n";
import { toast } from "../shared/notice";
import { WAYS, type Way } from "../ui/SignInButtons";
import { mount } from "../ui/mount";
import { ProfilePage } from "./ProfilePage";

// back from linking a cloud account: say how it went, where the accounts are
const CLOUDS: Record<string, string> = { google: "Google Drive", onedrive: "OneDrive" };
const back = new URLSearchParams(location.search);
const linked = CLOUDS[back.get("linked") ?? ""], failed = CLOUDS[back.get("linkError") ?? ""];
if (linked || failed) {
  history.replaceState(null, "", `${location.pathname}#assets`);
  if (linked) toast(t("profile.cloud.linked", { name: linked }), "ok");
  else toast(t("profile.cloud.failed", { name: failed! }), "err");
}

// back from connecting with Google or Discord
const SAID: Record<string, "ok" | "err"> = { connected: "ok", taken: "err", failed: "err", denied: "err" };
for (const way of Object.keys(WAYS) as Way[]) {
  const how = back.get(way) ?? "";
  if (!SAID[how]) continue;
  history.replaceState(null, "", `${location.pathname}#account`);
  toast(t(`profile.way.${how}`, { name: WAYS[way] }), SAID[how]);
}

mount(<ProfilePage />);
