// LastChanges.tsx — the last changes at the table, each to undo or redo (those who run it).
import { useEffect } from "react";
import type { LogEntry } from "@criticaltable/shared";
import undoIcon from "../../../../assets/rotateLeftIcon.png";
import redoIcon from "../../../../assets/rotateRightIcon.png";
import { t as tr } from "../../../i18n/i18n";
import { ActionButton } from "../../../ui/ActionButton";
import { redoChange, undoChange } from "../../store/actions";
import { socket } from "../../network/sockets";
import { useTable } from "../../store/useTable";
import { Section } from "../drawer/Section";

const KINDS: Record<LogEntry["kind"], string> = { move: tr("log.moved"), change: tr("log.changed"), roll: tr("log.roll"), gone: tr("log.deleted") };
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** "Orc, Orc, Mage" → "Orc ×2, Mage" */
const together = (names: string[]) => [...new Set(names)].map(n => { const c = names.filter(x => x === n).length; return c > 1 ? `${n} ×${c}` : n; }).join(", ");

export function LastChanges() {
  const log = useTable(s => s.log);
  useEffect(() => { socket.emit("log:get", {}); }, []);
  return (
    <Section id="last-changes" title={tr("log.title")}>
      {!log.length && <p className="hint">{tr("log.none")}</p>}
      <ul className="log-list">
        {log.map(e => {
          const does = tr(e.done ? "common.undo" : "log.redo");
          return (
            <li key={e.id} className={e.done ? "log-entry" : "log-entry undone"}>
              <span className="log-what">
                <strong>{together(e.names) || e.who}</strong> {e.what ?? KINDS[e.kind]}
                <small>{e.kind === "roll" && e.what ? `${KINDS.roll} · ` : ""}{e.who} · {time(e.at)}</small>
              </span>
              <ActionButton className="icon-button" title={does} aria-label={does} act={() => (e.done ? undoChange(e.id) : redoChange(e.id))}><img src={e.done ? undoIcon : redoIcon} alt="" /></ActionButton>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
