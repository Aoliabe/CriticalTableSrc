// socketRequest.ts — a socket event that gets an answer in another event, as a promise.
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@criticaltable/shared";
import { Refused, Unreachable } from "./api";
import { serverText, t } from "../i18n/i18n";

export type TableSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type Data<F> = F extends (...args: infer A) => void ? A[0] : never;
type ErrorEvent = Extract<keyof ServerToClientEvents, `${string}:error`>;

const WAIT_MS = 10_000;

/** Sends `event` and waits for `success` (its data) or `failed` (throws its message). */
export function request<E extends keyof ClientToServerEvents, S extends keyof ServerToClientEvents>(
  socket: TableSocket, event: E, data: Data<ClientToServerEvents[E]>, success: S, failed: ErrorEvent,
  /** for answers that other requests may also get */
  mine: (d: Data<ServerToClientEvents[S]>) => boolean = () => true,
): Promise<Data<ServerToClientEvents[S]>> {
  const s = socket as unknown as Socket;          // the typed events are checked by the signature above
  const won: string = success;
  return new Promise((resolve, reject) => {
    const ok = (d: any) => { if (mine(d)) { done(); resolve(d); } };
    const no = (d: { message: string }) => { done(); reject(new Refused(serverText(d.message), 400)); };
    const timer = setTimeout(() => { done(); reject(new Unreachable(t("common.serverIsnTAnswering"))); }, WAIT_MS);
    const done = () => { clearTimeout(timer); s.off(won, ok); s.off(failed, no); };
    s.on(won, ok);
    s.on(failed, no);
    s.emit(event, data);
  });
}
