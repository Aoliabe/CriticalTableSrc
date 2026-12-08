// names.ts — the display name of whoever is on a socket (looked up once, then kept on the socket).
import type { AppSocket } from "../../core/socket";

export type NameOf = (socket: AppSocket) => Promise<string>;

export const createNames = (people: { nameOf(userId: number): Promise<string | null> }): NameOf => async ({ data }) => {
  if (data.displayName) return data.displayName;
  const name = data.guest?.name || (data.userId ? await people.nameOf(data.userId) : null) || "";
  data.displayName = name;
  return name;
};
