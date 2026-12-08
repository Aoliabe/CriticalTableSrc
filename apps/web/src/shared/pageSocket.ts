// pageSocket.ts — the page's one connection to the server, made the first time something needs it (the table, the
// profile, or only the restart alert on pages that need nothing else).
import { io } from "socket.io-client";
import type { TableSocket } from "./socketRequest";

let socket: TableSocket | null = null;
export const pageSocket = (): TableSocket => (socket ??= io("/", { withCredentials: true }));
