// OutsideBack.tsx — back from Google or Discord: straight in, or with one thing still missing (a name, or the password of the account
// that already has that email).
import { useEffect } from "react";
import { Unreachable, api } from "../shared/api";
import { rememberUser } from "../shared/auth";
import { Field, Form } from "../ui/Form";
import { SignInButton, WAYS, type Way } from "../ui/SignInButtons";
import { useAction } from "../ui/useAction";
import { useLoad } from "../ui/useLoad";
import { nextPage } from "./next";
import { t } from "../i18n/i18n";

/** Where someone is back from, and how it went. */
export function backFrom(search: string): { way: Way; page: string } | null {
  const q = new URLSearchParams(search), way = (Object.keys(WAYS) as Way[]).find(w => q.has(w));
  return way ? { way, page: q.get(way)! } : null;
}
/** What went wrong, in words. */
export const problemOf = (way: Way, page: string): string | undefined => ({
  failed: t("login.couldnTLogYou", { way: WAYS[way] }),
  denied: t("login.youDidnTLet", { way: WAYS[way] }),
  unverified: t("login.hasnTCheckedEmail", { way: WAYS[way] }),
  suspended: t("login.accountSuspendedBreakingTerms"),

} as Record<string, string>)[page];

type Pending = { page: "new" | "link"; email: string; name: string; password: boolean };

/** `fresh`: a new account; on its profile (not at a table it was invited to) it's offered the tutorial. */
async function enter(fresh = false) {
  const me = await api.get<{ id: number; displayName: string }>("/api/me");
  rememberUser(me.id, me.displayName);
  const next = nextPage(location.search);
  location.replace(fresh && next === "profile.html" ? "profile.html?welcome=1" : next);
}

/** Logged in already. */
export function OutsideIn({ way }: { way: Way }) {
  useEffect(() => { enter().catch(() => location.replace(`login.html?${way}=failed`)); }, []);
  return <p>{t("login.logging")}</p>;
}

export function OutsideStep({ way }: { way: Way }) {
  const { data, error } = useLoad(() => api.get<Pending>(`/api/${way}/pending`), []);
  const { run, ...state } = useAction(async (f: FormData) => {
    if (data!.page === "new") await api.post(`/api/${way}/join`, { displayName: f.get("displayName") });
    else await api.post(`/api/${way}/link`, { password: f.get("password") });
    await enter(data!.page === "new");
  }, err => (err instanceof Unreachable ? t("login.networkErrorTryingLog") : err.message));
  if (error) return <><p role="alert">{error.message}</p><p className="entrance-foot"><a href="login.html">{t("common.backLogin")}</a></p></>;
  if (!data) return null;
  if (data.page === "new") return (
    <>
      <h1>{t("login.chooseName")}</h1>
      <Form id="outsideForm" submit={t("sessions.enter")} onSubmit={run} {...state}>
        <Field label={t("account.displayName")} id="displayName" type="text" autoComplete="nickname" defaultValue={data.name} maxLength={30} required autoFocus />
      </Form>
    </>
  );
  return (
    <>
      <h1>{t("login.youAlreadyHaveAccount")}</h1>
      <p>{data.email}</p>
      {data.password
        ? <Form id="outsideForm" submit={t("login.connectWith", { way: WAYS[way] })} onSubmit={run} {...state}>
            <Field label={t("login.passwordJustOnce")} id="password" type="password" autoComplete="current-password" required autoFocus />
          </Form>
        : <NoPassword way={way} />}
      <p className="entrance-foot"><a href="login.html">{t("common.backLogin")}</a></p>
    </>
  );
}

/** Made with the other way: they log in there. */
function NoPassword({ way }: { way: Way }) {
  const other: Way = way === "google" ? "discord" : "google", next = new URLSearchParams(location.search).get("next");
  return (
    <>
      <p>{t("login.madeWithOther", { other: WAYS[other], way: WAYS[way] })}</p>
      <SignInButton way={other} query={() => (next ? { next } : {}) as Record<string, string>} />
    </>
  );
}
