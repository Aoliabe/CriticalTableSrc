// JoinRequests.tsx — in a table's Manage window: who asked to join (accept or reject), and how many players and spectators it takes.
import { useEffect, useState } from "react";
import { TABLE_CARD, type JoinRequest, type JoinWants, type TableCard } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { InlineNotice } from "../../ui/InlineNotice";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";

const base = (sessionId: string) => `/api/session-access/${encodeURIComponent(sessionId)}/requests`;
const WAIT_MS = 15_000;            // looks again for new requests this often while the window is open

/** The requests waiting; `changed`: someone was let in. */
export function JoinRequests({ sessionId, changed }: { sessionId: string; changed: () => Promise<void> }) {
  const t = useT();
  const { data, reload } = useLoad(() => api.get<JoinRequest[]>(base(sessionId)), [sessionId]);
  useEffect(() => { const id = setInterval(() => void reload(), WAIT_MS); return () => clearInterval(id); }, [reload]);
  if (!data?.length) return null;
  const decide = async (r: JoinRequest, role: JoinWants | null) => {
    await api.post(`${base(sessionId)}/${r.request_id}`, role ? { approve: true, role } : { approve: false });
    await reload();
    if (role) await changed();
  };
  return (
    <section className="join-requests">
      <h3>{t("manage.requests")}</h3>
      <ul className="profile-list">
        {data.map(r => (
          <li key={r.request_id}>
            <span className="asset-name">{r.name}{r.guest && ` (${t("manage.guest")})`}</span>
            <div className="member-controls">
              {(r.wants ? [r.wants] : (["player", "spectator"] as const)).map(w => (
                <ActionButton key={w} className="gold-button" act={() => decide(r, w)}>{t(`manage.accept.${w}`)}</ActionButton>
              ))}
              <ActionButton className="red-button" act={() => decide(r, null)}>{r.wants ? t(`manage.reject.${r.wants}`) : t("requests.deny")}</ActionButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Edit = { public: boolean; card: TableCard };

/** How many players and spectators the table takes; the finder stops listing it for that once they're all taken. */
export function TableSlots({ sessionId }: { sessionId: string }) {
  const t = useT();
  const { data, reload } = useLoad(() => api.get<Edit>(`/api/finder/${sessionId}`), [sessionId]);
  const [spots, setSpots] = useState<{ playerSpots: number; spectatorSpots: number } | null>(null);
  useEffect(() => { if (data) setSpots({ playerSpots: data.card.playerSpots, spectatorSpots: data.card.spectatorSpots }); }, [data]);
  const { run, notice } = useAction(async (next: { playerSpots: number; spectatorSpots: number }) => {
    const { system, languages, hours, about } = data!.card;
    await api.post(`/api/finder/${sessionId}`, { system, languages, hours, about, ...next });
    await reload();
    return { kind: "ok", text: t("common.saved"), ms: 1500 };
  }, err => err.message);
  if (!data || !spots) return null;
  const clamp = (v: string) => Math.max(0, Math.min(TABLE_CARD.spots, Math.floor(Number(v)) || 0));
  const field = (k: "playerSpots" | "spectatorSpots", id: string, label: string, n: number) => (
    <label>{label}
      <input id={id} type="number" min={0} max={TABLE_CARD.spots} value={spots[k]}
             onChange={e => setSpots({ ...spots, [k]: clamp(e.target.value) })}
             onBlur={() => { if (spots[k] !== data.card[k]) void run(spots); }} />
      <small>{t("manage.atTable", { n })}</small>
    </label>
  );
  return (
    <div className="table-slots">
      {field("playerSpots", "manageSlotsPlayers", t("manage.slots.player"), data.card.players)}
      {field("spectatorSpots", "manageSlotsSpectators", t("manage.slots.spectator"), data.card.spectators)}
      <InlineNotice notice={notice} />
    </div>
  );
}
