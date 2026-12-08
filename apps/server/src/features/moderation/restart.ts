// restart.ts — the admin's "the server will restart" alert: sent to every open socket, kept here until the restart time
// passes (or the admin takes it back), and sent again to every socket that connects meanwhile. Only in memory: the
// restart itself ends it.
import { randomUUID } from "node:crypto";
import { cleanRestartAlert, type RestartAlert, type RestartAlertEvent } from "@criticaltable/shared";
import type { AppServer, AppSocket } from "../../core/socket";
import { invalid } from "../../core/errors";

type Log = (adminId: number, action: string, target: string, note?: string) => Promise<void>;

export function createRestartAlerts({ io, log }: { io: AppServer; log: Log }) {
  let alert: RestartAlert | null = null;
  let ends: ReturnType<typeof setTimeout> | undefined;

  const current = () => (alert && alert.at > Date.now() ? alert : null);
  const event = (): RestartAlertEvent => ({ alert: current(), now: Date.now() });
  const tellEveryone = () => { io.emit("restart:alert", event()); };
  const clear = () => { alert = null; clearTimeout(ends); ends = undefined; };

  return {
    current,

    /** An admin warns everyone; a new alert takes the place of the one in force. */
    async send(adminId: number, input: { hours?: unknown; minutes?: unknown; message?: unknown }) {
      const clean = cleanRestartAlert(input);
      if ("error" in clean) throw invalid(clean.error);
      clear();
      alert = { id: randomUUID(), at: Date.now() + clean.ms, message: clean.message };
      ends = setTimeout(() => { clear(); tellEveryone(); }, clean.ms);
      ends.unref?.();
      tellEveryone();
      await log(adminId, "restart alert", new Date(alert.at).toISOString(), clean.message);
      return { alert, now: Date.now() };
    },

    /** The admin takes it back. */
    async cancel(adminId: number) {
      const had = current();
      clear();
      tellEveryone();
      if (had) await log(adminId, "restart alert cancelled", new Date(had.at).toISOString());
    },

    /** A socket that just connected learns of the alert in force, if any. */
    greet(socket: AppSocket) { if (current()) socket.emit("restart:alert", event()); },
  };
}
export type RestartAlerts = ReturnType<typeof createRestartAlerts>;
