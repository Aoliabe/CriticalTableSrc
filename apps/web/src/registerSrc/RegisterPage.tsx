import { Unreachable, api } from "../shared/api";
import { rememberUser } from "../shared/auth";
import { Entrance } from "../ui/Entrance";
import { Field, Form } from "../ui/Form";
import { SignInButtons } from "../ui/SignInButtons";
import { useAction } from "../ui/useAction";
import { t } from "../i18n/i18n";

export function RegisterPage() {
  const { run, ...state } = useAction(async (f: FormData) => {
    const me = await api.post<{ user_id: number; display_name: string }>("/api/register", {
      email: f.get("email"), password: f.get("password"), displayName: f.get("displayName"), terms: f.get("terms") === "on",
    });
    rememberUser(me.user_id, me.display_name);
    location.href = "profile.html?welcome=1";                          // a new account is logged in right away
  }, err => err instanceof Unreachable ? t("register.networkErrorWhileRegistering") : t("register.couldNotRegister", { message: err.message }));

  return (
    <Entrance title={t("register.createAccount")}>
      <SignInButtons />
      <div className="entrance-or">{t("common.or")}</div>
      <Form id="registerForm" submit={t("common.register")} onSubmit={run} {...state}>
        <Field label={t("account.email")} id="email" type="email" autoComplete="username" required />
        <Field label={t("account.password")} id="password" type="password" autoComplete="new-password" required />
        <Field label={t("account.displayName")} id="displayName" type="text" autoComplete="nickname" required />
        <label className="register-terms"><input type="checkbox" id="terms" name="terms" required />{" "}
          {t("register.agreeTo")} <a href="/terms.html" target="_blank" rel="noopener">{t("account.terms")}</a></label>
      </Form>
      <p className="entrance-foot">{t("register.alreadyRegistered")} <a href="login.html">{t("common.logIn")}</a></p>
    </Entrance>
  );
}
