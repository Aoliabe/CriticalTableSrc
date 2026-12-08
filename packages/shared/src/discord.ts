// The Discord channel of a table.

/** What's posted there by itself. */
export type DiscordSettings = {
  /** the next session, when its date is set */
  schedule: boolean;
  /** handouts, when they're shown to everyone */
  handouts: boolean;
  /** what everyone sees in the chat: never secret rolls */
  rolls: boolean;
  /** the chat's messages (never the table's own notices) */
  chat: boolean;
};
export const DISCORD_SETTINGS: DiscordSettings = { schedule: true, handouts: false, rolls: false, chat: false };

export const cleanDiscordSettings = (raw: any, from: DiscordSettings = DISCORD_SETTINGS): DiscordSettings => {
  const pick = (k: keyof DiscordSettings) => (typeof raw?.[k] === "boolean" ? raw[k] as boolean : from[k]);
  return { schedule: pick("schedule"), handouts: pick("handouts"), rolls: pick("rolls"), chat: pick("chat") };
};

/** For the owner and the admins. */
export type DiscordStatus = {
  /** this server has an application at Discord */
  available: boolean;
  /** the channel, to open it; null: none */
  channel: string | null;
  settings: DiscordSettings;
};
