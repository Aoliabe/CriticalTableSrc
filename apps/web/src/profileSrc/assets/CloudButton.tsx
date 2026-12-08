// CloudButton.tsx — links a cloud account, or unlinks it.
import { useState } from "react";
import { api } from "../../shared/api";
import { forgetClouds, type Provider } from "../../shared/cloudSave";
import { useT } from "../../i18n/i18n";
import { InlineNotice } from "../../ui/InlineNotice";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";

export function CloudButton({ id, provider, name }: { id: string; provider: Provider; name: string }) {
  const { data, reload } = useLoad(() => api.get<{ linked: boolean }>(`/api/auth/${provider}/status`), [provider]);
  const t = useT();
  const [over, setOver] = useState(false);
  const linked = !!data?.linked;

  const { run, busy, notice } = useAction(async () => {
    if (!linked) { location.href = `/api/auth/${provider}/start`; return; }
    await api.post(`/api/auth/${provider}/revoke`);
    forgetClouds();
    await reload();
  }, err => err.message);

  return (
    <>
      <button type="button" id={id} className={linked ? "blue-button" : "grey-button"} disabled={busy} onClick={() => void run()}
              onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
        {!linked ? t("assets.authorize", { name }) : over ? t("assets.cancelAuth") : t("assets.linked", { name })}
      </button>
      <InlineNotice notice={notice} />
    </>
  );
}
