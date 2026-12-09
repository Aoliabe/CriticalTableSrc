// AccountPanel.tsx — your name and email, your password, what your account is connected with, the language, the newsletter, support, the dice skin.
import { useState } from "react";
import { LANGS, getLang, setLang, useT, type Lang } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { Field, Form } from "../../ui/Form";
import { InlineNotice } from "../../ui/InlineNotice";
import { SignInButton, WAYS, type Way } from "../../ui/SignInButtons";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";
import { PublicCard } from "./PublicCard";
import { diceSkin } from "@criticaltable/shared";
import { DICE_SKINS, chooseSkin, claimSkin, skinUrl, useMySkins } from "../../sessionSrc/dice3d/skins";

export type Me = {
  id: number; displayName: string; email: string; hasPassword: boolean; newsletter: boolean;
  /** accepted the terms of service in force */ termsAccepted: boolean;
  /** the site language kept on the account */ language: string | null;
};

export function AccountPanel({ me, changed }: { me: Me; changed: () => Promise<void> }) {
  const t = useT();
  return (
    <div id="accountPanel" className="profile-wrapper">
      <section className="account-section">
        <h2>{t("card.title")}</h2>
        <PublicCard me={me} />
      </section>
      <section className="account-section">
        <h2>{t("account.nameEmail")}</h2>
        <NameAndEmail key={`${me.displayName} ${me.email}`} me={me} changed={changed} />
      </section>
      <section className="account-section">
        <h2>{t("account.password")}</h2>
        {me.hasPassword ? <Password /> : <NoPassword email={me.email} />}
      </section>
      <section className="account-section">
        <h2>{t("account.connected")}</h2>
        <ul className="account-ways">{(Object.keys(WAYS) as Way[]).map(way => <Outside key={way} way={way} />)}</ul>
      </section>
      <section className="account-section">
        <h2>{t("account.language")}</h2>
        <Language />
      </section>
      <section className="account-section">
        <h2>{t("account.newsletter")}</h2>
        <Newsletter on={me.newsletter} />
      </section>
      <section className="account-section">
        <h2>{t("account.support")}</h2>
        <Support email={me.email} />
      </section>
      <section className="account-section">
        <h2>{t("account.diceSkin")}</h2>
        <DiceSkin />
      </section>
      <section className="account-section">
        <h2>{t("account.legal")}</h2>
        <p>
          <a href="/terms.html" target="_blank" rel="noopener">{t("account.terms")}</a>
          {" · "}
          <a href="/privacy.html" target="_blank" rel="noopener">{t("account.privacy")}</a>
        </p>
      </section>
    </div>
  );
}

/** Each language in its own name; the page changes as soon as one is picked. */
function Language() {
  const t = useT();
  return (
    <div className="account-form">
      <select id="language" className="select-dropdown" aria-label={t("account.language")} value={getLang()}
              onChange={e => setLang(e.target.value as Lang)}>
        {(Object.keys(LANGS) as Lang[]).map(l => <option key={l} value={l} lang={l}>{LANGS[l]}</option>)}
      </select>
    </div>
  );
}

/** Off unless they tick it; saved as soon as it changes. */
function Newsletter({ on }: { on: boolean }) {
  const t = useT();
  const [checked, setChecked] = useState(on);
  const { run, busy, notice } = useAction(async (next: boolean) => {
    setChecked(next);
    try { await api.post("/api/newsletter", { on: next }); }
    catch (err) { setChecked(!next); throw err; }
    return { kind: "ok", text: t("common.saved") };
  }, err => err.message);
  return (
    <div className="account-form">
      <label className="account-check">
        <input id="newsletter" type="checkbox" checked={checked} disabled={busy} onChange={e => void run(e.target.checked)} />
        {t("account.newsletterAsk")}
      </label>
      <InlineNotice notice={notice} />
    </div>
  );
}

function NameAndEmail({ me, changed }: { me: Me; changed: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState(me.displayName), [email, setEmail] = useState(me.email);
  const newName = name.trim() !== me.displayName, newEmail = email.trim().toLowerCase() !== me.email.toLowerCase();
  const { run, ...state } = useAction(async (f: FormData) => {
    await api.post("/api/update-profile", { displayName: newName ? name.trim() : "", email: newEmail ? email : "", currentPassword: f.get("emailPassword") ?? "" });
    await changed();
  }, err => err.message);
  return (
    <Form className="account-form" onSubmit={run} {...state}
          submit={<button type="submit" className="gold-button" disabled={state.busy || !(newName || newEmail)}>{t("account.save")}</button>}>
      <Field label={t("account.displayName")} id="newDisplayName" type="text" autoComplete="nickname" maxLength={30} required value={name} onChange={e => setName(e.target.value)} />
      <Field label={t("account.email")} id="newEmail" type="email" autoComplete="email" required disabled={!me.hasPassword} value={email} onChange={e => setEmail(e.target.value)} />
      {newEmail && <Field label={t("account.currentPassword")} id="emailPassword" type="password" autoComplete="current-password" required />}
    </Form>
  );
}

function Password() {
  const t = useT();
  const [password, setPassword] = useState(""), [again, setAgain] = useState("");
  const { run, ...state } = useAction(async (f: FormData) => {
    if (password !== again) return { kind: "err", text: t("account.mismatch") };
    await api.post("/api/change-password", { currentPassword: f.get("currentPassword"), newPassword: password });
    localStorage.removeItem("ownerId");
    location.replace("login.html?password=changed");
  }, err => err.message);
  return (
    <Form className="account-form" onSubmit={run} {...state}
          submit={<button type="submit" className="gold-button" disabled={state.busy}>{t("account.changePassword")}</button>}>
      <Field label={t("account.currentPassword")} id="currentPassword" type="password" autoComplete="current-password" required />
      <Field label={t("account.newPassword")} id="newPassword" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
      <Field label={t("account.newPasswordAgain")} id="newPasswordAgain" type="password" autoComplete="new-password" minLength={8} required value={again} onChange={e => setAgain(e.target.value)} />
      {again && password !== again && <p className="form-hint">{t("account.mismatch")}</p>}
    </Form>
  );
}

/** They log in with Google or Discord. */
function NoPassword({ email }: { email: string }) {
  const t = useT();
  return (
    <div className="account-form">
      <p>{t("account.noPassword")}</p>
      <div><ActionButton className="gold-button" act={async () => {
        await api.post("/api/forgot-password", { email });
        return { kind: "ok", text: t("account.sentTo", { email }), ms: 0 };
      }}>{t("account.emailLink")}</ActionButton></div>
    </div>
  );
}

/** Sent as they are (the team reads English); shown in the chosen language. */
const TOPICS = ["Bug", "Question", "Idea", "Account", "Other"];

/** A message to the team; the answer goes to their account's email. */
function Support({ email }: { email: string }) {
  const t = useT();
  const [topic, setTopic] = useState(TOPICS[0]), [text, setText] = useState("");
  const { run, ...state } = useAction(async () => {
    const r = await api.post<{ message: string }>("/api/support", { topic, text });
    setText("");
    return { kind: "ok", text: r.message };
  }, err => err.message);
  return (
    <Form className="account-form" onSubmit={run} {...state}
          submit={<button type="submit" className="gold-button" disabled={state.busy || !text.trim()}>{t("account.send")}</button>}>
      <label htmlFor="supportTopic">{t("account.subject")}</label>
      <select id="supportTopic" value={topic} onChange={e => setTopic(e.target.value)}>
        {TOPICS.map(x => <option key={x} value={x}>{t(`account.topic.${x.toLowerCase()}`)}</option>)}
      </select>
      <label htmlFor="supportText">{t("account.message")}</label>
      <textarea id="supportText" rows={6} maxLength={4000} required value={text} onChange={e => setText(e.target.value)} />
      <p className="form-hint">{t("account.answerAt", { email })}</p>
    </Form>
  );
}

function Outside({ way }: { way: Way }) {
  const t = useT();
  const { data, reload } = useLoad(() => api.get<{ available: boolean; connected: boolean }>(`/api/${way}/status`), []);
  if (!data || (!data.available && !data.connected)) return null;
  const name = WAYS[way];
  return (
    <li>
      {data.connected
        ? <><span>{t("account.connectedWith", { name })}</span><ActionButton className="grey-button" confirm={{ question: t("account.disconnectAsk", { name }), yes: t("account.disconnect") }}
                                                               act={async () => { await api.post(`/api/${way}/disconnect`); await reload(); }}>{t("account.disconnect")}</ActionButton></>
        : <SignInButton way={way} label={t("account.connectWith", { name })} query={() => ({ connect: "1" })} />}
    </li>
  );
}

/** The skin your 3D dice roll with (when the dice panel picks "Skin"), and event skins to claim. */
function DiceSkin() {
  const t = useT();
  const mine = useMySkins();
  const [error, setError] = useState("");
  if (!mine) return null;
  const pick = (id: string | null) => { setError(""); chooseSkin(id).catch((e: Error) => setError(e.message)); };
  const claim = (id: string) => { setError(""); claimSkin(id).catch((e: Error) => setError(e.message)); };
  const chosen = diceSkin(mine.chosen);
  return (
    <>
      <label htmlFor="diceSkin">{t("account.diceSkinPick")}</label>
      <select id="diceSkin" value={mine.chosen ?? ""} onChange={e => pick(e.target.value || null)}>
        <option value="">{t("account.diceSkinNone")}</option>
        {DICE_SKINS.filter(s => mine.owned.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {chosen && <img className="dice-skin-preview" src={skinUrl(chosen)} alt="" />}
      {mine.claimable.map(id => diceSkin(id)).map(s => s && (
        <div key={s.id} className="dice-skin-claim">
          <img className="dice-skin-preview" src={skinUrl(s)} alt="" />
          <span>{s.name}{s.claim && ` · ${s.claim.event}`}</span>
          <button type="button" className="gold-button" onClick={() => claim(s.id)}>{t("account.diceSkinClaim")}</button>
        </div>
      ))}
      <InlineNotice notice={error ? { kind: "err", text: error } : null} />
    </>
  );
}
