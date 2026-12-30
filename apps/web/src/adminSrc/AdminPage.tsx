// AdminPage.tsx — the admin page (admin.html, linked from nowhere): reported assets, takedowns, bans by email, the CyberTipline,
// the newsletter, the terms of service, who is online, the restart alert and the log. Only accounts with users.is_admin = 1 get past "Not found", and only after typing their password.
import { GLASS_DEFAULT, type DiceSkin, type SkinGlass } from "@criticaltable/shared";
import { nameStyle, nameUrl, skinUrl } from "../sessionSrc/dice3d/skins";
import { tryDice } from "../sessionSrc/dice3d";
import { SkinName } from "../sessionSrc/dice3d/SkinParts";
import { RESTART_DEFAULT_MESSAGE, RESTART_HOURS_MAX, RESTART_MESSAGE_MAX, TERMS_MAX, fillRestartMessage, type RestartAlertEvent } from "@criticaltable/shared";
import { useEffect, useState } from "react";
import { Refused, api } from "../shared/api";
import { ActionButton } from "../ui/ActionButton";
import { Field, Form } from "../ui/Form";
import { InlineNotice } from "../ui/InlineNotice";
import { useAction } from "../ui/useAction";
import { useHash } from "../ui/useHash";
import { useLoad } from "../ui/useLoad";
import { HoursGrid } from "../ui/card/HoursGrid";
import { dayNames, empty, offset } from "../ui/card/hours";
import { QUIET_HOURS, quietest } from "./quietHours";

type Status = "open" | "dismissed" | "actioned";
type Report = {
  id: number; assetId: number | null; reason: string; details: string; status: Status; createdAt: string; handledAt: string | null;
  ncmecReportId: string | null; reporterName: string | null; reporterEmail: string | null;
  ownerId: number | null; ownerName: string; ownerEmail: string; ownerBanned: boolean;
  title: string | null; link: string; provider: string; type: string;
  takenDown: boolean; takedownReason: string | null; reports: number;
};
type Ban = { email: string; reason: string; createdAt: string; bannedBy: string | null };
type Copy = { id: number; how: "copy" | "original" | "link"; title: string | null; type: string; ownerName: string; ownerEmail: string; shareRule: string; createdAt: string; takenDown: boolean };
type Storage = {
  database: number; biggest: { table: string; bytes: number }[]; disk: { total: number; free: number } | null; full: boolean; sheetsMax: number;
  accounts: { id: number; name: string; email: string; sheets: number; maps: number; characters: number; tables: number }[];
};
type Online = { people: number; guests: number; connections: number; tables: { id: string; name: string; people: number }[]; at: number };
type Activity = { weeks: number; total: number[]; busiest: number[] };
type Action = { at: string; admin: string | null; action: string; target: string; note: string };

const REASONS: Record<string, string> = {
  spam: "Spam", nudity: "Nudity or sexual content", child: "Child sexual abuse", hate: "Hate speech or symbols",
  violence: "Violence or gore", harassment: "Bullying or harassment", copyright: "Intellectual property", scam: "Scam or fraud", other: "Something else",
};
const when = (d: string | null) => (d ? new Date(d).toLocaleString() : "");

export function AdminPage() {
  const { data, error, reload } = useLoad(() => api.get<{ unlocked: boolean }>("/api/admin/me"), []);
  const status = error instanceof Refused ? error.status : 0;
  useEffect(() => { if (status === 401) location.replace("login.html"); }, [status]);
  useEffect(() => {                                        // the half hour is over
    const locked = () => void reload();
    window.addEventListener("admin:locked", locked);
    return () => window.removeEventListener("admin:locked", locked);
  }, [reload]);

  if (status === 404) return <p className="page-container">Not found.</p>;
  if (error && status !== 401) return <p className="page-container" role="alert">{error.message} <a href="admin.html">Try again</a></p>;
  if (!data) return null;
  return data.unlocked ? <Admin lock={reload} /> : <Unlock done={reload} />;
}

/** Things that change something; when the half hour is over, the page asks for the password again. */
async function adminPost<T = unknown>(path: string, body: unknown = {}) {
  try { return await api.post<T>(`/api/admin/${path}`, body); }
  catch (err) { if (err instanceof Refused && err.status === 403 && /password again/.test(err.message)) window.dispatchEvent(new Event("admin:locked")); throw err; }
}
async function adminGet<T>(path: string) {
  try { return await api.get<T>(`/api/admin/${path}`); }
  catch (err) { if (err instanceof Refused && err.status === 403) window.dispatchEvent(new Event("admin:locked")); throw err; }
}

function Unlock({ done }: { done: () => Promise<void> }) {
  const { run, ...state } = useAction(async (f: FormData) => {
    await api.post("/api/admin/unlock", { password: f.get("adminPassword") });
    await done();
  }, err => err.message);
  return (
    <div className="page-container profile-wrapper account-form">
      <h2>Admin</h2>
      <Form id="unlockForm" submit="Open" onSubmit={run} {...state}>
        <Field label="Your password" id="adminPassword" type="password" autoComplete="current-password" required autoFocus />
      </Form>
    </div>
  );
}

const TABS = { reports: "Reports", bans: "Bans", newsletter: "Newsletter", news: "News", terms: "Terms", privacy: "Privacy", online: "Online", storage: "Storage", restart: "Restart", tutorial: "Tutorial", diceSkins: "Dice skins", log: "Log" } as const;
type Tab = keyof typeof TABS;

function Admin({ lock }: { lock: () => Promise<void> }) {
  const hash = useHash();
  const tab: Tab = hash in TABS ? (hash as Tab) : "reports";
  const { data: storage, reload: reloadStorage } = useLoad(() => adminGet<Storage>("storage"), []);
  return (
    <div className="page-container">
      <nav className="profile-buttons-row" aria-label="Admin">
        {(Object.keys(TABS) as Tab[]).map(k => (
          <a key={k} href={`#${k}`} className={k === tab ? "gold-button" : "grey-button"} aria-current={k === tab ? "page" : undefined}>{TABS[k]}</a>
        ))}
        <ActionButton className="grey-button" act={async () => { await api.post("/api/admin/lock"); await lock(); }}>Lock</ActionButton>
        <a className="grey-button" href="profile.html">Profile</a>
      </nav>
      {storage?.full && tab !== "storage" && <p role="alert">⚠ The server's disk is {usedPart(storage.disk!)}% full. <a href="#storage">Storage</a></p>}
      {tab === "reports" && <Reports />}
      {tab === "bans" && <Bans />}
      {tab === "newsletter" && <Newsletter />}
      {tab === "news" && <News />}
      {tab === "terms" && <Terms doc="terms" />}
      {tab === "privacy" && <Terms doc="privacy" />}
      {tab === "online" && <OnlineNow />}
      {tab === "storage" && <StorageTab s={storage} reload={reloadStorage} />}
      {tab === "restart" && <Restart />}
      {tab === "tutorial" && <Tutorial />}
      {tab === "diceSkins" && <DiceSkins />}
      {tab === "log" && <Log />}
    </div>
  );
}

// ---------------------------------------------------------------- reports
function Reports() {
  const [status, setStatus] = useState<Status>("open");
  const { data, error, reload } = useLoad(
    () => adminGet<{ reports: Report[]; cybertip: { configured: boolean; environment: string } }>(`reports?status=${status}`), [status]);
  return (
    <div className="profile-wrapper">
      <h2>Reports</h2>
      <select className="select-dropdown" aria-label="Which reports" value={status} onChange={e => setStatus(e.target.value as Status)}>
        <option value="open">Open</option><option value="actioned">Taken down</option><option value="dismissed">Dismissed</option>
      </select>
      {error && <p role="alert">{error.message}</p>}
      {data && !data.reports.length && <p>No reports.</p>}
      {data?.reports.map(r => <ReportRow key={r.id} r={r} cybertip={data.cybertip} changed={reload} />)}
    </div>
  );
}

function ReportRow({ r, cybertip, changed }: { r: Report; cybertip: { configured: boolean; environment: string }; changed: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const child = r.reason === "child";
  const act = (path: string, body: object = {}) => async () => { await adminPost(`reports/${r.id}/${path}`, body); await changed(); };
  return (
    <section className="account-section admin-report" id={`report${r.id}`}>
      <h3>{child ? "⚠ " : ""}{REASONS[r.reason] ?? r.reason} · report {r.id}{r.reports > 1 ? ` · reported by ${r.reports} people` : ""}</h3>
      <dl>
        <dt>Asset</dt><dd>{r.title || "(no title)"} [{r.type}] · {r.provider} · <code>{r.link}</code>{r.assetId ? ` · asset ${r.assetId}` : " · removed by its owner"}</dd>
        <dt>Owner</dt><dd>{r.ownerName} &lt;{r.ownerEmail}&gt;{r.ownerBanned ? " · BANNED" : ""}</dd>
        <dt>Reported by</dt><dd>{r.reporterName ?? "(deleted account)"}{r.reporterEmail ? ` <${r.reporterEmail}>` : ""} on {when(r.createdAt)}</dd>
        {r.details && <><dt>Their words</dt><dd>{r.details}</dd></>}
        {r.takenDown && <><dt>Taken down</dt><dd>{r.takedownReason}</dd></>}
        {r.handledAt && <><dt>Handled</dt><dd>{when(r.handledAt)}</dd></>}
        {r.ncmecReportId && <><dt>CyberTipline</dt><dd>report {r.ncmecReportId}</dd></>}
      </dl>
      <Preview r={r} />
      <div className="profile-buttons-row">
        <input className="session-input-text" placeholder="Note (optional)" aria-label="Note" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
        {r.status === "open" && <ActionButton className="grey-button" act={act("dismiss", { note })}>Dismiss</ActionButton>}
        {r.assetId && !r.takenDown && <ActionButton className="red-button" act={act("takedown", { note })}>Take down</ActionButton>}
        {r.assetId && !r.takenDown && !r.ownerBanned && (
          <ActionButton className="red-button" confirm={{ question: `Take down and ban ${r.ownerEmail}?`, yes: "Ban" }}
                        act={act("takedown", { note, ban: true })}>Take down and ban the owner</ActionButton>
        )}
        {r.takenDown && <ActionButton className="grey-button" act={act("restore")}>Restore</ActionButton>}
        {r.takenDown && !r.ownerBanned && (
          <ActionButton className="red-button" confirm={{ question: `Ban ${r.ownerEmail}?`, yes: "Ban" }}
                        act={async () => { await adminPost("ban", { email: r.ownerEmail, reason: note || r.reason }); await changed(); }}>Ban the owner</ActionButton>
        )}
      </div>
      <Copies r={r} note={note} />
      {child && <CyberTip r={r} cybertip={cybertip} changed={changed} />}
    </section>
  );
}

const HOW: Record<Copy["how"], string> = { copy: "copied from it", original: "it was copied from this", link: "same link" };
/** The other library items with the same file, for you to choose which go too. */
function Copies({ r, note }: { r: Report; note: string }) {
  const { data, error, reload } = useLoad(() => adminGet<{ copies: Copy[] }>(`reports/${r.id}/copies`), [r.id, r.takenDown]);
  const [chosen, setChosen] = useState<number[]>([]);
  if (error) return <p role="alert">{error.message}</p>;
  if (!data?.copies.length) return null;
  const up = data.copies.filter(c => !c.takenDown), all = up.length > 0 && up.every(c => chosen.includes(c.id));
  return (
    <details className="admin-copies" open={r.takenDown && up.length > 0}>
      <summary>{data.copies.length} other{data.copies.length === 1 ? "" : "s"} with this file{up.length < data.copies.length ? ` · ${data.copies.length - up.length} taken down` : ""}</summary>
      {up.length > 1 && <label><input type="checkbox" checked={all} onChange={() => setChosen(all ? [] : up.map(c => c.id))} /> All</label>}
      <ul className="profile-list">
        {data.copies.map(c => (
          <li key={c.id}>
            <label>
              <input type="checkbox" disabled={c.takenDown} checked={chosen.includes(c.id)} onChange={() => setChosen(chosen.includes(c.id) ? chosen.filter(x => x !== c.id) : [...chosen, c.id])} />{" "}
              {c.title || "(no title)"} [{c.type}] · {c.ownerName} &lt;{c.ownerEmail}&gt; · {HOW[c.how]} · {c.shareRule} · {when(c.createdAt)}{c.takenDown ? " · TAKEN DOWN" : ""}
            </label>{" "}
            {r.reason !== "child" && <a href={`/api/admin/reports/${r.id}/copies/${c.id}/file`} target="_blank" rel="noopener">Open</a>}
          </li>
        ))}
      </ul>
      {up.length > 0 && (
        <ActionButton className="red-button" disabled={!chosen.length} confirm={{ question: `Take down ${chosen.length}?`, yes: "Take down" }}
                      act={async () => { await adminPost(`reports/${r.id}/copies/takedown`, { ids: chosen, note }); setChosen([]); await reload(); }}>Take down the chosen</ActionButton>
      )}
    </details>
  );
}

/** The file as it is now, from where its owner keeps it. Child abuse reports stay hidden until asked. */
function Preview({ r }: { r: Report }) {
  const [shown, setShown] = useState(false);
  const src = `/api/admin/reports/${r.id}/file`;
  if (!shown)
    return (
      <p>
        <button type="button" className="grey-button" onClick={() => (r.type === "pdf" ? window.open(src, "_blank", "noopener") : setShown(true))}>
          {r.reason === "child" ? "Show the file (it may be illegal material: only if you must)" : "Show the file"}
        </button>
      </p>
    );
  return (
    <div className="admin-preview">
      {r.type === "video" ? <video src={src} controls muted /> : r.type === "audio" ? <audio src={src} controls /> : <img src={src} alt={r.title ?? "Reported file"} />}
      <button type="button" className="grey-button" onClick={() => setShown(false)}>Hide</button>
    </div>
  );
}

/** NCMEC's CyberTipline: sent through its API when it's set up, otherwise the words to paste into its form. */
function CyberTip({ r, cybertip, changed }: { r: Report; cybertip: { configured: boolean; environment: string }; changed: () => Promise<void> }) {
  const [text, setText] = useState<string | null>(null);
  const { run, busy, notice } = useAction(async () => {
    setText((await adminGet<{ text: string }>(`reports/${r.id}/cybertip`)).text);
  }, err => err.message);
  return (
    <div className="admin-cybertip">
      <h4>CyberTipline (NCMEC)</h4>
      <p>US law requires reporting child sexual abuse material. The report names the account holder; CriticalTable never held the file.</p>
      <div className="profile-buttons-row">
        <button type="button" className="grey-button" disabled={busy} onClick={() => void run()}>Show the report text</button>
        {!r.ncmecReportId && (cybertip.configured
          ? <ActionButton className="red-button" confirm={{ question: `Send to the CyberTipline (${cybertip.environment})?`, yes: "Send" }}
                          act={async () => { const { id } = await adminPost<{ id: string }>(`reports/${r.id}/cybertip`); await changed(); return { kind: "ok", text: `Sent: report ${id}`, ms: 0 }; }}>
              Send to the CyberTipline ({cybertip.environment})
            </ActionButton>
          : <a className="red-button" href="https://report.cybertip.org/" target="_blank" rel="noopener noreferrer">Open the CyberTipline form</a>)}
        <InlineNotice notice={notice} />
      </div>
      {text && (
        <>
          <textarea readOnly rows={10} value={text} aria-label="Report text" />
          <ActionButton className="grey-button" act={async () => { await navigator.clipboard.writeText(text); return { kind: "ok", text: "Copied." }; }}>Copy</ActionButton>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- bans
function Bans() {
  const { data, error, reload } = useLoad(() => adminGet<{ bans: Ban[] }>("bans"), []);
  const [email, setEmail] = useState(""), [reason, setReason] = useState("");
  const { run, ...state } = useAction(async () => {
    const { account } = await adminPost<{ account: boolean }>("ban", { email, reason });
    setEmail(""); setReason("");
    await reload();
    return { kind: "ok", text: account ? "Banned, and logged out everywhere." : "Banned: no account has that email yet, and none can register with it." };
  }, err => err.message);
  return (
    <div className="profile-wrapper">
      <h2>Ban by email</h2>
      <Form id="banForm" className="account-form" submit="Ban" onSubmit={() => void run()} {...state}>
        <Field label="Email" id="banEmail" type="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Field label="Reason" id="banReason" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
      </Form>
      <h2>Banned</h2>
      {error && <p role="alert">{error.message}</p>}
      {data && !data.bans.length && <p>Nobody.</p>}
      <ul className="profile-list">
        {data?.bans.map(b => (
          <li key={b.email}>
            <span>{b.email} · {b.reason || "no reason given"} · {when(b.createdAt)}{b.bannedBy ? ` by ${b.bannedBy}` : ""}</span>{" "}
            <ActionButton className="grey-button" confirm={{ question: `Unban ${b.email}?`, yes: "Unban" }}
                          act={async () => { await adminPost("unban", { email: b.email }); await reload(); }}>Unban</ActionButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- the newsletter
const MAX_FILES = 3, MAX_BYTES = 3 * 1024 * 1024;
const base64 = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] ?? "");
  r.onerror = () => no(r.error);
  r.readAsDataURL(f);
});

function Newsletter() {
  const [subject, setSubject] = useState(""), [text, setText] = useState(""), [testTo, setTestTo] = useState("");
  const [language, setLanguage] = useState("");                // "": everyone; "en", "pt": those whose site shows it
  const [files, setFiles] = useState<File[]>([]);
  const send = async (test: boolean) => {
    if (files.length > MAX_FILES || files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) throw new Error("At most 3 files, 3 MB in all");
    const attachments = await Promise.all(files.map(async f => ({ filename: f.name, content: await base64(f) })));
    const { sent, of } = await adminPost<{ sent: number; of: number }>("newsletter", { subject, text, attachments, language, testTo: test ? testTo : undefined });
    return { kind: "ok" as const, text: `Sent to ${sent} of ${of}.`, ms: 0 };
  };
  return (
    <div className="profile-wrapper account-form admin-news">
      <h2>Newsletter</h2>
      <label htmlFor="newsSubject">Subject</label>
      <input id="newsSubject" maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} />
      <label htmlFor="newsText">Message</label>
      <textarea id="newsText" rows={12} maxLength={20000} value={text} onChange={e => setText(e.target.value)} />
      <label htmlFor="newsFiles">Attachments (up to 3, 3 MB in all)</label>
      <input id="newsFiles" type="file" multiple onChange={e => setFiles([...(e.target.files ?? [])])} />
      <label htmlFor="newsLanguage">To those who use the site in</label>
      <select id="newsLanguage" className="select-dropdown" value={language} onChange={e => setLanguage(e.target.value)}>
        <option value="">Any language</option><option value="en">English (and those who never chose)</option><option value="pt">Português</option>
      </select>
      <label htmlFor="newsTestTo">Test address</label>
      <input id="newsTestTo" type="email" value={testTo} onChange={e => setTestTo(e.target.value)} />
      <div className="profile-buttons-row">
        <ActionButton className="grey-button" disabled={!testTo} act={() => send(true)}>Send a test</ActionButton>
        <ActionButton className="red-button" confirm={{ question: `Send to everyone who asked for it${language ? ` and uses the site in ${LANGUAGE_NAMES[language]}` : ""}?`, yes: "Send" }} act={() => send(false)}>Send to the subscribers</ActionButton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the terms of service
const LANGUAGE_NAMES: Record<string, string> = { en: "English", pt: "Português" };

/** The terms in force. Publishing new ones asks everyone to agree again and puts a news item in every profile;
 *  a small fix (a typo) changes them in place and asks nobody. The privacy policy works the same (HTML, nobody agrees to it:
 *  publishing only puts the news item). */
function Terms({ doc }: { doc: "terms" | "privacy" }) {
  const terms = doc === "terms";
  const { data, error, reload } = useLoad(() => adminGet<{ version: number; text: string; updatedAt: string }>(doc), [doc]);
  const [text, setText] = useState<string | null>(null);
  const [minor, setMinor] = useState(false);
  const draft = text ?? data?.text ?? "";
  const changed = !!data && draft !== data.text;
  const save = async () => {
    const r = await adminPost<{ version: number; minor: boolean }>(doc, { text: draft, minor });
    setText(null); setMinor(false);
    await reload();
    return { kind: "ok" as const, ms: 0, text: r.minor ? "Fixed in place, no news."
      : `Published as version ${r.version}: ${terms ? "everyone is asked to agree again" : "a news item tells everyone"}.` };
  };
  return (
    <div className="profile-wrapper account-form admin-news">
      <h2>{terms ? "Terms of service" : "Privacy policy"}</h2>
      {!terms && <p>Plain text: each line a paragraph, "1. Heading" lines become headings, shown by <a href="/privacy.html" target="_blank" rel="noopener">/privacy.html</a>.</p>}
      {error && <p role="alert">{error.message}</p>}
      {data && <p>Version {data.version}, last changed {when(data.updatedAt)}. {draft.length.toLocaleString()} of {TERMS_MAX.toLocaleString()} characters.</p>}
      <label htmlFor="termsText">{terms ? "The terms" : "The policy"}</label>
      <textarea id="termsText" className="admin-terms" rows={24} maxLength={TERMS_MAX} value={draft} disabled={!data} onChange={e => setText(e.target.value)} />
      <label className="admin-check">
        <input type="checkbox" checked={minor} onChange={e => setMinor(e.target.checked)} /> A small fix (a typo): {terms ? "don't ask everyone to agree again" : "no news item"}
      </label>
      <div className="profile-buttons-row">
        <button type="button" className="grey-button" disabled={!changed} onClick={() => setText(null)}>Undo the changes</button>
        <ActionButton className={minor ? "gold-button" : "red-button"} disabled={!changed}
                      confirm={minor ? undefined : { question: terms ? "Publish the new terms? Everyone will have to agree to them again." : "Publish the new privacy policy? A news item tells everyone.", yes: "Publish" }}
                      act={save}>{minor ? "Save the fix" : terms ? "Publish new terms" : "Publish new policy"}</ActionButton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- news in everyone's profile
type NewsItem = { id: number; kind: string; on: string; title: string | null; text: string | null; link: string | null };

/** A news item written here shows in every profile's news panel (newest first, unread ones stand out). */
function News() {
  const { data, error, reload } = useLoad(() => adminGet<{ news: NewsItem[] }>("news"), []);
  const [title, setTitle] = useState(""), [text, setText] = useState(""), [link, setLink] = useState("");
  const publish = async () => {
    await adminPost("news", { title, text, link });
    setTitle(""); setText(""); setLink("");
    await reload();
    return { kind: "ok" as const, text: "Published: it's in everyone's news panel.", ms: 0 };
  };
  return (
    <div className="profile-wrapper account-form admin-news">
      <h2>News</h2>
      <label htmlFor="postTitle">Title</label>
      <input id="postTitle" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} />
      <label htmlFor="postText">Text</label>
      <textarea id="postText" rows={6} maxLength={5000} value={text} onChange={e => setText(e.target.value)} />
      <label htmlFor="postLink">Link (optional: clicking the item opens it)</label>
      <input id="postLink" type="url" maxLength={500} placeholder="https://" value={link} onChange={e => setLink(e.target.value)} />
      <div className="profile-buttons-row">
        <ActionButton className="red-button" disabled={!title.trim() || !text.trim()}
                      confirm={{ question: "Publish this news item to everyone's profile?", yes: "Publish" }} act={publish}>Publish</ActionButton>
      </div>
      <h3>Published</h3>
      {error && <p role="alert">{error.message}</p>}
      <ul className="profile-list">
        {data?.news.map(n => (
          <li key={n.id}>
            {when(n.on)} · <strong>{n.title ?? `(${n.kind})`}</strong>{n.text ? ` · ${n.text}` : ""}{n.link ? ` · ${n.link}` : ""}
            {n.kind === "post" && <> <ActionButton className="grey-button" confirm={{ question: "Remove this news item?", yes: "Remove" }}
              act={async () => { await adminPost(`news/${n.id}/remove`); await reload(); return { kind: "ok" as const, text: "Removed.", ms: 0 }; }}>Remove</ActionButton></>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- the restart alert
/** Warns everyone connected, on every page, that the server restarts in so long; %time counts down there. */
function Restart() {
  const { data, error, reload } = useLoad(async () => {           // offset: the server's clock against this one
    const r = await adminGet<RestartAlertEvent>("restart-alert");
    return { alert: r.alert, offset: r.now - Date.now() };
  }, []);
  const [hours, setHours] = useState("0"), [minutes, setMinutes] = useState("10"), [message, setMessage] = useState(RESTART_DEFAULT_MESSAGE);
  const [, setNow] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = ((Number(hours) || 0) * 60 + (Number(minutes) || 0)) * 60_000;
  const alert = data?.alert ?? null;
  const left = alert && data ? alert.at - (Date.now() + data.offset) : 0;
  const send = async () => {
    await adminPost("restart-alert", { hours, minutes, message });
    await reload();
    return { kind: "ok" as const, text: "Sent to everyone connected.", ms: 0 };
  };
  const cancel = async () => {
    await adminPost("restart-alert/cancel");
    await reload();
    return { kind: "ok" as const, text: "Cancelled: the alert is gone from every page.", ms: 0 };
  };
  return (
    <div className="profile-wrapper account-form admin-news">
      <h2>Restart alert</h2>
      {error && <p role="alert">{error.message}</p>}
      <OnlineLine />
      <QuietLine />
      {alert && left > 0 && <>
        <p><strong>In force:</strong> restart at {new Date(Date.now() + left).toLocaleTimeString()}, {fillRestartMessage("%time", left)} from now.</p>
        <p>{fillRestartMessage(alert.message || RESTART_DEFAULT_MESSAGE, left)}</p>
        <div className="profile-buttons-row">
          <ActionButton className="grey-button" confirm={{ question: "Cancel the restart alert for everyone?", yes: "Cancel it" }} act={cancel}>Cancel the alert</ActionButton>
        </div>
      </>}
      <label htmlFor="restartHours">Hours</label>
      <input id="restartHours" type="number" min={0} max={RESTART_HOURS_MAX} step={1} value={hours} onChange={e => setHours(e.target.value)} />
      <label htmlFor="restartMinutes">Minutes</label>
      <input id="restartMinutes" type="number" min={0} max={59} step={1} value={minutes} onChange={e => setMinutes(e.target.value)} />
      <label htmlFor="restartMessage">Message (%time becomes the time left; left as it is, each page shows it in its own language)</label>
      <textarea id="restartMessage" rows={4} maxLength={RESTART_MESSAGE_MAX} value={message} onChange={e => setMessage(e.target.value)} />
      <button type="button" className="grey-button" disabled={message === RESTART_DEFAULT_MESSAGE} onClick={() => setMessage(RESTART_DEFAULT_MESSAGE)}>Default message</button>
      {ms > 0 && <p>Pages will show: {fillRestartMessage(message.trim() || RESTART_DEFAULT_MESSAGE, ms)}</p>}
      <div className="profile-buttons-row">
        <ActionButton className="red-button" disabled={ms <= 0}
                      confirm={{ question: `Alert everyone connected that the server restarts in ${fillRestartMessage("%time", ms)}?${alert ? " It replaces the alert in force." : ""}`, yes: "Alert" }}
                      act={send}>Alert</ActionButton>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- who is online
const peopleText = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
/** Who is connected right now: one person in two tabs counts once; the tables someone is at, the fullest first. */
function OnlineNow() {
  const { data, error, reload } = useLoad(() => adminGet<Online>("online"), []);
  return (
    <div className="profile-wrapper">
      <h2>Online now</h2>
      {error && <p role="alert">{error.message}</p>}
      {data && <>
        <p className="admin-online">
          <strong>{peopleText(data.people)}</strong>{data.guests > 0 && ` (${data.guests} guest${data.guests === 1 ? "" : "s"})`}
          {" · "}{data.tables.length} table{data.tables.length === 1 ? "" : "s"} in use · {data.connections} connection{data.connections === 1 ? "" : "s"}
          {" · "}<small>at {new Date(data.at).toLocaleTimeString()}</small>
        </p>
        {data.tables.length > 0 && (
          <ul className="profile-list">
            {data.tables.map(t => <li key={t.id}>{t.name} · {peopleText(t.people)}</li>)}
          </ul>
        )}
      </>}
      <div className="profile-buttons-row">
        <button type="button" className="grey-button" onClick={() => void reload()}>Refresh</button>
      </div>
      <ActiveHours />
    </div>
  );
}
/** One line of it, on the restart tab: whether now is a good time. */
function OnlineLine() {
  const { data } = useLoad(() => adminGet<Online>("online"), []);
  return data ? <p className="admin-online">Online now: <strong>{peopleText(data.people)}</strong> at {data.tables.length} table{data.tables.length === 1 ? "" : "s"}.</p> : null;
}

const quietText = (a: Activity) => {
  const names = dayNames();
  return quietest(a.total, offset()).map(q => `${names[q.day]} ${q.hour}:00–${(q.hour + QUIET_HOURS) % 24}:00${q.total ? ` (${q.total} active)` : ""}`).join(" · ");
};
/** The week by the hour: how many tables chatted or rolled in the last weeks, and the quietest times. */
function ActiveHours() {
  const { data, error } = useLoad(() => adminGet<Activity>("activity"), []);
  const most = Math.max(0, ...(data?.total ?? []));
  return (
    <section>
      <h3>Active hours</h3>
      {error && <p role="alert">{error.message}</p>}
      {data && most === 0 && <p>No chat or rolls in the last {data.weeks} weeks.</p>}
      {data && most > 0 && <>
        <p>Quietest: <strong>{quietText(data)}</strong></p>
        <HoursGrid hours={empty()} label="Active hours" cell={i => {
          const n = data.total[i]!;
          return n ? { className: `busy${Math.ceil(n / most * 4)}`, title: `${n} active in ${data.weeks} weeks, ${data.busiest[i]} in the busiest` } : { className: "", title: "none" };
        }} />
        <p><small>Tables with chat or rolls, last {data.weeks} weeks, your time. Brighter: more tables. Quiet play isn't seen.</small></p>
      </>}
    </section>
  );
}
/** The quietest times, on the restart tab. */
function QuietLine() {
  const { data } = useLoad(() => adminGet<Activity>("activity"), []);
  return data?.total.some(n => n > 0) ? <p className="admin-online">Quietest: <strong>{quietText(data)}</strong></p> : null;
}

// ---------------------------------------------------------------- storage
const sizeText = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
const usedPart = (d: { total: number; free: number }) => Math.round((1 - d.free / d.total) * 100);

/** How full the server is, and who takes the most of it. */
function StorageTab({ s, reload }: { s: Storage | null; reload: () => Promise<unknown> }) {
  return (
    <div className="profile-wrapper">
      <h2>Storage</h2>
      {s && <>
        {s.disk && <p role={s.full ? "alert" : undefined}>{s.full ? "⚠ " : ""}Disk: <strong>{usedPart(s.disk)}% full</strong> · {sizeText(s.disk.free)} free of {sizeText(s.disk.total)}</p>}
        <p>Database: <strong>{sizeText(s.database)}</strong> <small>({s.biggest.map(b => `${b.table} ${sizeText(b.bytes)}`).join(", ")})</small></p>
        <h3>Largest accounts</h3>
        <table className="admin-storage">
          <thead><tr><th>Account</th><th>Sheets (max {sizeText(s.sheetsMax)})</th><th>Maps</th><th>Characters</th><th>Tables</th></tr></thead>
          <tbody>
            {s.accounts.map(a => <tr key={a.id}><td>{a.name} &lt;{a.email}&gt;</td><td>{sizeText(a.sheets)}</td><td>{sizeText(a.maps)}</td><td>{a.characters}</td><td>{a.tables}</td></tr>)}
          </tbody>
        </table>
      </>}
      <div className="profile-buttons-row"><button type="button" className="grey-button" onClick={() => void reload()}>Refresh</button></div>
    </div>
  );
}

// ---------------------------------------------------------------- the tutorial
type TutorialItem = { id: number; title: string; type: string; file: string };
type TutorialState = { sessionId: string | null; name: string | null; copies: number; library: TutorialItem[]; files: string[] };
/** A table id, or a table's address (session.html?id=…). */
const tableIdOf = (text: string) => { const t = text.trim(); return /[?&]id=([^&#]+)/.exec(t)?.[1] ?? t; };

function Tutorial() {
  const { data, error, reload } = useLoad(() => adminGet<TutorialState>("tutorial"), []);
  const [table, setTable] = useState("");
  const save = async (id: string) => {
    await adminPost("tutorial", { sessionId: id });
    setTable("");
    await reload();
    return { kind: "ok" as const, text: id ? "Saved." : "No tutorial now.", ms: 0 };
  };
  const tryIt = async () => {
    const r = await api.post<{ session_id: string }>("/api/tutorial/start", { fresh: true });
    location.href = `/session.html?id=${encodeURIComponent(r.session_id)}`;
    return { kind: "ok" as const, text: "Opening…", ms: 0 };
  };
  return (
    <div className="profile-wrapper account-form admin-news">
      <h2>Tutorial</h2>
      <p>New players get their own copy of this table, as players.</p>
      {error && <p role="alert">{error.message}</p>}
      {data && <p>
        {data.sessionId ? <>Table: <a href={`/session.html?id=${encodeURIComponent(data.sessionId)}`}><strong>{data.name}</strong></a></> : "No table chosen."}
        {" · "}{data.copies} cop{data.copies === 1 ? "y" : "ies"} in use
      </p>}
      <label htmlFor="tutorialTable">Table id or address (a table you run)</label>
      <input id="tutorialTable" value={table} onChange={e => setTable(e.target.value)} placeholder="session.html?id=…" />
      <div className="profile-buttons-row">
        <ActionButton className="gold-button" disabled={!tableIdOf(table)} act={() => save(tableIdOf(table))}>Use this table</ActionButton>
        {data?.sessionId && <ActionButton className="grey-button" act={tryIt}>Try it as a player</ActionButton>}
        {data?.sessionId && <ActionButton className="grey-button" confirm={{ question: "Stop offering the tutorial?", yes: "Stop" }} act={() => save("")}>No tutorial</ActionButton>}
      </div>
      {data && <TutorialLibrary state={data} reload={reload} />}
    </div>
  );
}

/** The tutorial library: files of apps/web/assets/Tutorial that players pick in the tour (their sheet, their picture). */
function TutorialLibrary({ state, reload }: { state: TutorialState; reload: () => Promise<unknown> }) {
  const [file, setFile] = useState("");
  const free = state.files.filter(f => !state.library.some(i => i.file === f));
  const change = async (path: string, body: unknown) => {
    await adminPost(path, body);
    setFile("");
    await reload();
  };
  return (
    <>
      <h3>Tutorial library</h3>
      <p>What players pick when the tour shows them the library. Files come from <code>apps/web/assets/Tutorial</code>.</p>
      <ul className="profile-list">
        {state.library.map(i => (
          <li key={i.id}>{i.title} <small>({i.type} · {i.file})</small>{" "}
            <ActionButton className="grey-button btn-compact" act={() => change("tutorial/library/remove", { id: i.id })}>Remove</ActionButton>
          </li>
        ))}
        {!state.library.length && <li>Empty.</li>}
      </ul>
      <div className="profile-buttons-row">
        <select className="select-dropdown" aria-label="File to add" value={file} onChange={e => setFile(e.target.value)}>
          <option value="">{free.length ? "A file of the folder…" : "Every file is in"}</option>
          {free.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <ActionButton className="gold-button" disabled={!file} act={() => change("tutorial/library", { file })}>Add</ActionButton>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- dice skins
/** A skin's glass: off, or each setting; "Try" throws every die with the skin as it is in the form (not saved yet). */
function GlassFields({ edit, setEdit }: { edit: DiceSkin; setEdit: (s: DiceSkin) => void }) {
  const gl = edit.glass ?? null, put = (patch: Partial<SkinGlass>) => setEdit({ ...edit, glass: { ...(gl ?? GLASS_DEFAULT), ...patch } });
  const slider = (k: "refract" | "ior" | "thick" | "glow" | "frost" | "fringe" | "see", label: string, min = 0, max = 100) => gl && (
    <label className="admin-glass-slider">{label} <b>{k === "ior" ? (gl[k] / 100).toFixed(2) : `${gl[k]}`}</b>
      <input type="range" min={min} max={max} value={gl[k]} onChange={e => put({ [k]: Number(e.target.value) })} /></label>
  );
  return (
    <fieldset className="admin-glass">
      <legend><label><input type="checkbox" checked={!!gl} onChange={e => setEdit({ ...edit, glass: e.target.checked ? { ...GLASS_DEFAULT } : null })} /> Glass</label>
        {" "}<small>(shows where the picture is see-through: lower its opacity, or use a PNG with clear parts)</small></legend>
      {gl && <>
        {slider("refract", "Light through")}
        {slider("ior", "Bend (index)", 100, 233)}
        {slider("thick", "Tint by thickness")}
        {slider("frost", "Frost")}
        {slider("fringe", "Color fringes")}
        {slider("see", "See-through")}
        {slider("glow", "Glow")}
        <div className="profile-buttons-row">
          <label>Tint <input type="color" value={gl.tint} onChange={e => put({ tint: e.target.value })} /></label>
          <label>Glow color <input type="color" value={gl.glowColor} onChange={e => put({ glowColor: e.target.value })} /></label>
        </div>
      </>}
      <button type="button" className="grey-button" disabled={!edit.file} onClick={() => void tryDice(edit)}>Try these dice</button>
    </fieldset>
  );
}

type AdminSkin = DiceSkin & { owners: number };
const NEW_SKIN: DiceSkin = { id: "", name: "", file: "", ink: "#f4f1e6", opacity: 100, font: null, inkOpacity: 100, nameFile: null, nameFrom: null, nameTo: null, offered: false, offerUntil: null };

function DiceSkins() {
  const { data, error, reload } = useLoad(() => adminGet<{ skins: AdminSkin[]; files: string[]; names: string[]; fonts: string[] }>("dice-skins"), []);
  const [edit, setEdit] = useState<DiceSkin>(NEW_SKIN);
  const [who, setWho] = useState(""), [giveId, setGiveId] = useState("");
  const set = (k: keyof DiceSkin) => (e: { target: { value: string } }) => setEdit({ ...edit, [k]: e.target.value || null });
  const { run: save, ...saving } = useAction(async () => {
    await adminPost("dice-skins", edit);
    setEdit(NEW_SKIN);
    await reload();
    return { kind: "ok", text: "Saved." };
  }, err => err.message);
  const hand = useAction(async (take: boolean) => {
    const { name } = await adminPost<{ name: string }>(take ? "dice-skins/take" : "dice-skins/give", { who, id: giveId });
    await reload();
    return { kind: "ok", text: `${take ? "Taken from" : "Given to"} ${name}.` };
  }, err => err.message);
  const known = data?.skins.some(s => s.id === edit.id);
  return (
    <div className="profile-wrapper">
      <h2>Dice skins</h2>
      {error && <p role="alert">{error.message}</p>}
      <ul className="profile-list">
        {data?.skins.map(s => (
          <li key={s.id} className="admin-skin">
            <img src={skinUrl(s.file)} alt="" width={40} height={40} />{" "}
            <SkinName skin={s} />{" "}
            <small>({s.id} · {s.file} · {s.opacity}% · {s.owners} own · {s.offered ? `offered${s.offerUntil ? ` until ${s.offerUntil}` : ""}` : "not offered"})</small>{" "}
            <button type="button" className="grey-button btn-compact" onClick={() => setEdit(s)}>Edit</button>{" "}
            <ActionButton className="grey-button btn-compact" confirm={{ question: `Remove ${s.name}? The ${s.owners} accounts that have it lose it.`, yes: "Remove" }}
                          act={async () => { await adminPost("dice-skins/remove", { id: s.id }); await reload(); }}>Remove</ActionButton>
          </li>
        ))}
        {data && !data.skins.length && <li>None.</li>}
      </ul>

      <h3>{known ? `Edit ${edit.id}` : "New skin"}</h3>
      <Form id="skinForm" className="account-form" submit="Save" onSubmit={() => void save()} {...saving}>
        <Field label="Id (letters, digits, dashes)" id="skinId" required value={edit.id} onChange={set("id")} />
        <Field label="Name" id="skinName" required maxLength={60} value={edit.name} onChange={set("name")} />
        <label htmlFor="skinFile">Picture (apps/web/assets/Dice)</label>
        <div className="profile-buttons-row">
          <select id="skinFile" className="select-dropdown" required value={edit.file} onChange={set("file")}>
            <option value="">Pick a file…</option>
            {data?.files.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          {edit.file && <img src={skinUrl(edit.file)} alt="" width={48} height={48} />}
        </div>
        <label htmlFor="skinNameFile">Name picture (apps/web/assets/claimDice; none: the name as text)</label>
        <div className="profile-buttons-row">
          <select id="skinNameFile" className="select-dropdown" value={edit.nameFile ?? ""} onChange={set("nameFile")}>
            <option value="">None</option>
            {data?.names.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          {edit.nameFile && <img className="dice-skin-name" src={nameUrl(edit.nameFile)} alt="" />}
        </div>
        <label htmlFor="skinOpacity">Opacity {edit.opacity}% (lower: the dice color shows through)</label>
        <input id="skinOpacity" type="range" min={10} max={100} step={5} value={edit.opacity} onChange={e => setEdit({ ...edit, opacity: Number(e.target.value) })} />
        <label htmlFor="skinFont">Numbers font (apps/web/assets/Dice/fonts)</label>
        <select id="skinFont" className="select-dropdown" value={edit.font ?? ""} onChange={set("font")}>
          <option value="">Default</option>
          {data?.fonts.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <label htmlFor="skinInkOpacity">Numbers opacity {edit.inkOpacity ?? 100}%</label>
        <input id="skinInkOpacity" type="range" min={10} max={100} step={5} value={edit.inkOpacity ?? 100} onChange={e => setEdit({ ...edit, inkOpacity: Number(e.target.value) })} />
        <GlassFields edit={edit} setEdit={setEdit} />
        <div className="profile-buttons-row">
          <label>Numbers <input type="color" value={edit.ink} onChange={set("ink")} /></label>
          <label>Name from <input type="color" value={edit.nameFrom ?? "#ffffff"} onChange={set("nameFrom")} /></label>
          <label>to <input type="color" value={edit.nameTo ?? "#ffffff"} onChange={set("nameTo")} /></label>
          <b style={nameStyle(edit)}>{edit.name || "Name"}</b>
        </div>
        <div className="profile-buttons-row">
          <label><input type="checkbox" checked={edit.offered} onChange={e => setEdit({ ...edit, offered: e.target.checked })} /> Offered (Get more)</label>
          <label>until <input type="date" value={edit.offerUntil ?? ""} onChange={set("offerUntil")} /></label>
        </div>
      </Form>
      {edit !== NEW_SKIN && <button type="button" className="grey-button" onClick={() => setEdit(NEW_SKIN)}>New skin instead</button>}

      <h3>Give or take</h3>
      <div className="profile-buttons-row">
        <input className="text-input" aria-label="Email or name" placeholder="Email or name" value={who} onChange={e => setWho(e.target.value)} />
        <select className="select-dropdown" aria-label="Skin" value={giveId} onChange={e => setGiveId(e.target.value)}>
          <option value="">Skin…</option>
          {data?.skins.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <ActionButton className="gold-button" disabled={!who || !giveId} act={() => hand.run(false)}>Give</ActionButton>
        <ActionButton className="grey-button" disabled={!who || !giveId} act={() => hand.run(true)}>Take</ActionButton>
      </div>
      <InlineNotice notice={hand.notice} />
    </div>
  );
}

// ---------------------------------------------------------------- the log
function Log() {
  const { data, error } = useLoad(() => adminGet<{ actions: Action[] }>("actions"), []);
  return (
    <div className="profile-wrapper">
      <h2>Log</h2>
      {error && <p role="alert">{error.message}</p>}
      <ul className="profile-list">
        {data?.actions.map((a, i) => <li key={i}>{when(a.at)} · {a.admin ?? "?"} · {a.action} · {a.target}{a.note ? ` · ${a.note}` : ""}</li>)}
      </ul>
    </div>
  );
}
