// NewsPanel.tsx — what's new, on the left like the table's chat. The newspaper (top-left) opens and closes it.
// Two kinds of news: written in news.ts (shipped with the page), and the site's own from the server (/api/news: new terms of
// service or privacy policy, and items written on the admin page). An item can be clicked when it does something: `open[kind]` from the page, or a link.
import { useEffect, useRef, useState } from "react";
import newsIcon from "../../../assets/newsIcon.png";
import { getLang, locale, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { IconButton } from "../../ui/IconButton";
import { useLoad } from "../../ui/useLoad";
import { NEWS } from "./news";

/** What the site's news items of each kind do when clicked. */
export type NewsOpeners = Partial<Record<string, () => void>>;
type SiteNews = { id: number; kind: string; on: string; title: string | null; text: string | null; link: string | null };
const openLink = (link: string) => () => window.open(link, "_blank", "noopener");
const OPEN_PRIVACY = openLink("/privacy.html");
type Item = { key: string; at: Date; title: string; text: string; unread: boolean; open?: () => void };

const READ = "ct-news-read", READ_SITE = "ct-news-read-site";
const readUpTo = (key: string) => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
const keep = (key: string, n: number) => { try { localStorage.setItem(key, String(n)); } catch { /* it's new again next time */ } };
const day = (at: Date) => at.toLocaleDateString(locale(), { dateStyle: "medium" });

export function NewsPanel({ open: openers = {} }: { open?: NewsOpeners }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(() => ({ page: readUpTo(READ), site: readUpTo(READ_SITE) }));
  const toggle = useRef<HTMLDivElement>(null);
  const { data } = useLoad(() => api.get<{ news: SiteNews[] }>("/api/news").then(r => r.news), []);
  const site = data ?? [];
  const newest = { page: Math.max(0, ...NEWS.map(n => n.id)), site: Math.max(0, ...site.map(n => n.id)) };

  const items: Item[] = [
    ...site.map(n => ({
      key: `site${n.id}`, at: new Date(n.on), unread: n.id > read.site,
      open: n.link ? openLink(n.link) : openers[n.kind] ?? (n.kind === "privacy" ? OPEN_PRIVACY : undefined),
      title: n.title ?? t(`news.${n.kind}.title`), text: n.text ?? t(`news.${n.kind}.text`),
    })),
    ...NEWS.map(n => ({
      key: `page${n.id}`, at: new Date(`${n.on}T12:00`), unread: n.id > read.page, title: n.title,
      text: n.text[getLang()] ?? n.text.en, open: n.link ? openLink(n.link) : undefined,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const unread = items.filter(i => i.unread).length;
  useEffect(() => { document.body.classList.toggle("news-open", open); return () => document.body.classList.remove("news-open"); }, [open]);

  const show = (now: boolean) => {
    setOpen(now);
    if (now) { keep(READ, newest.page); keep(READ_SITE, newest.site); }
    else setRead(newest);                                        // what's new stands out until it's closed
  };
  return (
    <>
      <div ref={toggle} style={{ display: "contents" }}>
        <IconButton className={open ? "news-open-button active" : "news-open-button"} icon={newsIcon} title={open ? t("news.close") : t("news.title")} aria-expanded={open} onClick={() => show(!open)}>
          {unread > 0 && !open && <span className="tab-badge">{unread}</span>}
        </IconButton>
      </div>
      <aside className="news-panel" aria-label={t("news.title")} hidden={!open} onKeyDown={e => {
        if (e.key !== "Escape") return;
        show(false);
        toggle.current!.querySelector("button")!.focus();
      }}>
        <div className="news-head">
          <h3>{t("news.title")}</h3>
          <button type="button" className="news-close" title={t("common.close")} aria-label={t("common.close")} onClick={() => show(false)}>×</button>
        </div>
        <ol className="news-list">
          {items.map(n => {
            const body = <>
              <div className="news-meta"><strong>{n.title}</strong><time dateTime={n.at.toISOString()}>{day(n.at)}</time></div>
              <p>{n.text}</p>
            </>;
            return (
              <li key={n.key} className={n.unread ? "news-item unread" : "news-item"}>
                {n.open ? <button type="button" className="news-open-item" onClick={n.open}>{body}</button> : body}
              </li>
            );
          })}
        </ol>
      </aside>
    </>
  );
}
