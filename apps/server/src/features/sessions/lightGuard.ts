// lightGuard.ts — what a light table doesn't have, refused here whatever the page shows: sheets on tokens, rolls on
// targets and effects, walls, doors, fog, lights, entrances and exits, drawings and more than one map (its one map's picture may change).
import type { TableMode } from "@criticaltable/shared";
import type { AppSocket } from "../../core/socket";

const NOT_ON_LIGHT = /^(fog:(draw|undo)|wall:(add|remove|door)|map:(add|copy|import|light|lights)|scene:(entrance|exits)|chat:(attack|damage|target|apply|armor|saved)|effect:add|draw:add)$/;

/** Would this event bring in something a light table doesn't have? */
export function refusedOnLight(event: string, data: any): boolean {
  if (NOT_ON_LIGHT.test(event)) return true;
  if (event === "token:update") return data?.patch?.character != null;     // linking a sheet; taking one off is fine
  if (event === "token:add") return data?.character != null;
  return false;
}

export const LIGHT_REFUSAL = "A light table doesn't have that";

/** At a light table, those events stop here: their answer, if they wait for one, says why. */
export function lightGuard({ mode }: { mode: (sessionId: string) => Promise<TableMode | null> }) {
  return (socket: AppSocket) => {
    socket.use((packet, next) => {
      const [event, data] = packet as unknown as [string, unknown], sessionId = socket.data.sessionId;
      if (!sessionId || !refusedOnLight(event, data)) return next();
      mode(sessionId).then(m => {
        if (m !== "light") return next();
        const answer = packet[packet.length - 1];
        if (typeof answer === "function") answer({ ok: false, error: LIGHT_REFUSAL });
      }, err => next(err instanceof Error ? err : new Error(String(err))));
    });
  };
}
