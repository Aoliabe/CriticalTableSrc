import { useState } from "react";
import { Unreachable, api } from "../shared/api";
import { Entrance } from "../ui/Entrance";
import { Field, Form } from "../ui/Form";
import { useAction } from "../ui/useAction";
import { t } from "../i18n/i18n";

const MISMATCH = t("account.mismatch");

export function ResetPage({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);

  const { run, ...state } = useAction(async () => {
    if (password !== confirm) return { kind: "err", text: MISMATCH };
    if (!token) return { kind: "err", text: t("reset.linkInvalidRequestNew") };
    const { message } = await api.post<{ message: string }>("/api/reset-password", { token, newPassword: password });
    setDone(true);
    setTimeout(() => { location.href = "login.html"; }, 1800);
    return { kind: "ok", text: t("reset.takingYouLoginPage", { message }), ms: 0 };
  }, err => err instanceof Unreachable ? t("reset.networkErrorTryAgain") : err.message);

  return (
    <Entrance title={t("reset.chooseNewPassword")}>
      <Form id="newPasswordForm" submit={t("reset.savePassword")} onSubmit={run} {...state} busy={state.busy || done}>
        <Field label={t("account.newPassword")} id="newPassword" type="password" autoComplete="new-password" minLength={8} required
               value={password} onChange={e => setPassword(e.target.value)} />
        <Field label={t("reset.confirm")} id="confirmPassword" type="password" autoComplete="new-password" minLength={8} required
               value={confirm} onChange={e => setConfirm(e.target.value)} />
        <p id="matchMsg" className="form-hint">{confirm && password !== confirm ? MISMATCH : ""}</p>
      </Form>
      <p className="entrance-foot"><a href="login.html">{t("common.backLogin")}</a></p>
    </Entrance>
  );
}
