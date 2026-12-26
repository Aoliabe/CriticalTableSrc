// ChatPanel.tsx — the table chat on the left. The speech-bubble button (top-left) opens and closes it. Its tabs show everything,
// only what isn't a roll, or only the rolls.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canEraseChat, plays, shownTotal, splitMentions, type ChatMessage } from "@criticaltable/shared";
import allChatIcon from "../../../../assets/allChatIcon.png";
import chatIcon from "../../../../assets/chatIcon.png";
import chatOnlyIcon from "../../../../assets/chatOnlyIcon.png";
import rollsIcon from "../../../../assets/rollsIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { lineOfRoll } from "../../../shared/rollLine";
import { eraseMessage } from "../../store/actions";
import { draftMacro, openChat } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { Composer } from "./Composer";
import { RollResult } from "./RollResult";
import { macroToken } from "./runMacro";
import { attacksOfToken } from "../sheets/sheetValues";
import { serverText, t } from "../../../i18n/i18n";

type Tab = "all" | "text" | "rolls";
const TABS: [Tab, string, string][] = [["all", allChatIcon, t("chat.everything")], ["text", chatOnlyIcon, t("chat.messages")], ["rolls", rollsIcon, t("common.rolls")]];
const isIn = (tab: Tab) => (m: ChatMessage) => tab === "all" || (tab === "rolls") === (m.kind === "roll");

export function ChatPanel() {
  const [tab, setTab] = useState<Tab>("all");
  const open = useTable(s => s.chatOpen), unread = useTable(s => s.unread), aiming = useTable(s => !!s.aiming && !s.aimHidden);
  const toggle = useRef<HTMLDivElement>(null);
  useEffect(() => { document.body.classList.toggle("chat-open", open); }, [open]);

  return (
    <>
      <div ref={toggle} style={{ display: "contents" }}>
        <IconButton className="chat-open-button" icon={chatIcon} title={open ? t("chat.closeChat") : t("chat.openChat")} aria-expanded={open}
                    onClick={() => openChat(!open)}>
          {unread > 0 && <span className="tab-badge">{unread}</span>}
        </IconButton>
      </div>
      <aside className={aiming ? "chat-panel aiming" : "chat-panel"} data-tour="chat" aria-label={t("chat.chat")} hidden={!open} onKeyDown={e => {
        if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node)) return;      // a dialog opened from here closes itself
        e.nativeEvent.stopImmediatePropagation();                // only the chat closes
        openChat(false);
        toggle.current!.querySelector("button")!.focus();
      }}>
        <div className="drawer-head">
          <h3>{t("chat.chat")}</h3>
          <button type="button" className="drawer-close" title={t("chat.closeChat")} aria-label={t("chat.closeChat")} onClick={() => openChat(false)}>×</button>
        </div>
        <nav className="drawer-tabs chat-tabs" role="tablist">
          {TABS.map(([id, icon, label]) => (
            <IconButton key={id} className={id === tab ? "drawer-tab active" : "drawer-tab"} icon={icon} title={label} role="tab" aria-selected={id === tab} onClick={() => setTab(id)} />
          ))}
        </nav>
        <Messages key={tab} tab={tab} open={open} />
        <Composer open={open} />
      </aside>
      {!open && <Ticker />}
    </>
  );
}

// ------------------------------------------------------------------ phones: the newest line over the map
/** One line with the newest message while the chat is closed (shown on phones only, by CSS); a tap opens the chat. */
function Ticker() {
  const last = useTable(s => s.messages?.[s.messages.length - 1]);
  const [shown, setShown] = useState<number | null>(null);
  const seen = useRef(last?.id);                               // what was there when the chat closed was read already
  useEffect(() => {
    if (!last || last.id === seen.current) return;
    setShown(last.id);
    const hide = setTimeout(() => setShown(null), 8000);
    return () => clearTimeout(hide);
  }, [last?.id]);
  if (!last || shown !== last.id) return null;
  const said = last.kind === "roll" && last.result ? `${last.result.label || last.result.expression} = ${shownTotal(last.result)}`
    : last.kind === "event" ? serverText(last.body) : last.body;
  return (
    <button type="button" className="chat-ticker" onClick={() => openChat(true)}>
      {last.kind !== "event" && <strong>{last.name}: </strong>}{said}
    </button>
  );
}

// ------------------------------------------------------------------ what was said
function Messages({ tab, open }: { tab: Tab; open: boolean }) {
  const messages = useTable(s => s.messages)?.filter(isIn(tab)), myKey = useTable(s => s.myKey), erases = canEraseChat(useTable(s => s.role));
  const list = useRef<HTMLOListElement>(null);
  const atBottom = useRef(true);
  const last = messages?.[messages.length - 1];

  // keep the newest in view, unless you scrolled up to read
  useLayoutEffect(() => {
    if (atBottom.current || last?.author === myKey) list.current!.scrollTop = list.current!.scrollHeight;
  }, [last, open, myKey]);
  // and when what's under the list grows (the targets marked, a longer message being written)
  useEffect(() => {
    const seen = new ResizeObserver(() => { if (atBottom.current) list.current!.scrollTop = list.current!.scrollHeight; });
    seen.observe(list.current!);
    return () => seen.disconnect();
  }, []);

  return (
    <ol ref={list} className="chat-list" aria-live="polite" onScroll={e => {
      const l = e.currentTarget;
      if (l.clientHeight) atBottom.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
    }}>
      {messages?.length === 0 && (
        <li className="chat-empty">
          <strong>{tab === "rolls" ? t("chat.noRollsYet") : t("chat.noMessagesYet")}</strong>
        </li>
      )}
      {messages?.map(m => <Message key={m.id} message={m} me={myKey} erases={erases} />)}
    </ol>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The macro window, filled in with this roll: an attack of the sheet that rolled it (or of yours) by its name. */
async function macroOf({ result, private: hidden }: ChatMessage) {
  const from = result!.targeted?.roller ?? macroToken()?.id;
  const attacks = result!.targeted && from ? await attacksOfToken(from).catch(() => []) : [];
  draftMacro(lineOfRoll(result!, attacks.map(a => a.label), hidden));
}

function Message({ message: m, me, erases }: { message: ChatMessage; me: string; erases: boolean }) {
  const mayMake = useTable(s => plays(s.role)) && !!m.result && !!lineOfRoll(m.result);
  const forMe = m.author !== me && m.mentions.some(x => x.key === me);
  const look = [m.kind === "event" ? "chat-event" : "chat-msg", m.author === me && "mine", forMe && "for-me", m.private && "private"].filter(Boolean).join(" ");
  const erase = erases && <button type="button" className="chat-erase" title={t("chat.erase")} aria-label={t("chat.erase")} onClick={() => eraseMessage(m.id)}>×</button>;
  if (m.kind === "event") return <li className={look} title={[m.name, time(m.at), m.private && t("chat.playersDonTSee")].filter(Boolean).join(" · ")}>{erase}<Words message={{ ...m, body: serverText(m.body) }} me={me} /></li>;
  return (
    <li className={look} title={m.private ? t("chat.playersDonTSee") : undefined}>
      <div className="chat-meta"><strong>{m.name}</strong><span><time>{time(m.at)}</time>
        {mayMake && <button type="button" className="chat-erase chat-macro" title={t("macros.fromRoll")} aria-label={t("macros.fromRoll")} onClick={() => void macroOf(m)}>+</button>}{erase}</span></div>
      {m.kind === "roll" && m.result ? <RollResult roll={m.result} id={m.id} author={m.author} /> : <p className="chat-text"><Words message={m} me={me} /></p>}
    </li>
  );
}

/** What was said; the names in it stand out, yours more. */
function Words({ message: m, me }: { message: ChatMessage; me: string }) {
  return splitMentions(m.body, m.mentions).map((p, i) =>
    p.mention ? <mark key={i} className={p.mention.key === me ? "mention me" : "mention"}>{p.text}</mark> : p.text);
}
