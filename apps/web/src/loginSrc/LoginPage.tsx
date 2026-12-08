import { useState } from "react";
import { Unreachable, api } from "../shared/api";
import { rememberUser } from "../shared/auth";
import { Entrance } from "../ui/Entrance";
import { Field, Form } from "../ui/Form";
import { useAction } from "../ui/useAction";
import { SignInButtons } from "../ui/SignInButtons";
import { OutsideIn, OutsideStep, backFrom, problemOf } from "./OutsideBack";
import { nextPage } from "./next";
import { t } from "../i18n/i18n";

function LoginForm({ onForgot }: { onForgot: () => void }) {
  const { run, ...state } = useAction(async (f: FormData) => {
    const { id } = await api.post<{ id: number }>("/api/login", {
      email: f.get("email"), password: f.get("password"), remember: f.has("remember"),
    });
    rememberUser(id);
    location.href = nextPage(location.search);
  }, err => err instanceof Unreachable ? t("login.networkErrorTryingLog") : t("login.couldNotLog", { message: err.message }));

  return (
    <Form id="loginForm" submit={t("sessions.enter")} onSubmit={run} {...state}>
      <Field label={t("account.email")} id="email" type="email" autoComplete="username" required />
      <Field label={t("account.password")} id="password" type="password" autoComplete="current-password" required />
      <div className="entrance-row">
        <label><input type="checkbox" id="remember" name="remember" /> {t("login.keepMeSigned")}</label>
        <button type="button" className="link-button" onClick={onForgot}>{t("login.forgotPassword")}</button>
      </div>
    </Form>
  );
}

function ForgotForm() {
  const { run, ...state } = useAction(async (f: FormData) => {
    const { message } = await api.post<{ message: string }>("/api/forgot-password", { email: f.get("resetEmail") });
    return { kind: "ok", text: message, ms: 10000 };
  }, err => err.message);

  return (
    <Form id="forgotForm" submit={t("login.sendResetLink")} onSubmit={run} {...state}>
      <Field label={t("account.email")} id="resetEmail" type="email" autoComplete="email" required autoFocus />
    </Form>
  );
}

/** What to take along to Google or Discord: where they were going, and whether to keep them signed in. */
export function takeAlong(): Record<string, string> {
  const next = new URLSearchParams(location.search).get("next"), remember = document.querySelector<HTMLInputElement>("#remember")?.checked;
  return { ...(next ? { next } : {}), ...(remember ? { remember: "1" } : {}) };
}

export function LoginPage() {
  const [forgot, setForgot] = useState(false);
  const back = backFrom(location.search), problem = back && problemOf(back.way, back.page);
  if (back?.page === "in") return <Entrance><OutsideIn way={back.way} /></Entrance>;
  if (back?.page === "new" || back?.page === "link") return <Entrance><OutsideStep way={back.way} /></Entrance>;
  if (forgot) return (
    <Entrance title={t("login.forgotPassword")}>
      <ForgotForm />
      <p className="entrance-foot"><button type="button" className="link-button" onClick={() => setForgot(false)}>{t("common.backLogin")}</button></p>
    </Entrance>
  );
  return (
    <Entrance title={t("login.welcomeBack")}>
      {new URLSearchParams(location.search).get("password") === "changed" && <p role="status" className="inline-notice" data-kind="ok">{t("login.passwordWasChangedPlease")}</p>}
      {problem && <p role="alert" className="inline-notice" data-kind="err">{problem}</p>}
      <SignInButtons query={takeAlong} />
      <div className="entrance-or">{t("common.or")}</div>
      <LoginForm onForgot={() => setForgot(true)} />
      <p className="entrance-foot">{t("login.noAccountYet")} <a href="register.html">{t("common.register")}</a></p>
    </Entrance>
  );
}
