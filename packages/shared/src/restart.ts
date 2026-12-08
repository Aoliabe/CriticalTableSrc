// restart.ts — the admin's warning that the server will restart soon: what the admin sends, what every page receives,
// and how the remaining time is written in its message.

/** The admin page's message until the admin writes another; sent unchanged, each page shows it in its own language. */
export const RESTART_DEFAULT_MESSAGE = "ATTENTION! SERVER WILL RESTART TO BE UPDATED IN %time. SAVE YOUR GAMES. THANK YOU FOR YOUR UNDERSTANDING";
export const RESTART_MESSAGE_MAX = 500;
export const RESTART_HOURS_MAX = 48;

/** The one alert in force. `message` "" = the default wording, in each reader's language. `at`: when the restart comes (ms since 1970, server clock). */
export type RestartAlert = { id: string; at: number; message: string };
/** `now` is the server's clock when sent, so a page whose clock is off still counts down right. `alert` null: no alert (cancelled or over). */
export type RestartAlertEvent = { alert: RestartAlert | null; now: number };

const whole = (v: unknown) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) ? n : NaN;
};

/** What the admin typed, checked: how long until the restart and the message ("" = the default). Or why it can't be sent. */
export function cleanRestartAlert(input: { hours?: unknown; minutes?: unknown; message?: unknown }): { ms: number; message: string } | { error: string } {
  const hours = input.hours === undefined || input.hours === "" ? 0 : whole(input.hours);
  const minutes = input.minutes === undefined || input.minutes === "" ? 0 : whole(input.minutes);
  if (!(hours >= 0 && hours <= RESTART_HOURS_MAX)) return { error: `Hours: a whole number from 0 to ${RESTART_HOURS_MAX}` };
  if (!(minutes >= 0 && minutes <= 59)) return { error: "Minutes: a whole number from 0 to 59" };
  const ms = (hours * 60 + minutes) * 60_000;
  if (ms <= 0) return { error: "Give it at least a minute" };
  const text = typeof input.message === "string" ? input.message.trim() : "";
  if (text.length > RESTART_MESSAGE_MAX) return { error: `The message: at most ${RESTART_MESSAGE_MAX} characters` };
  return { ms, message: text === RESTART_DEFAULT_MESSAGE ? "" : text };
}

/** "1h 05m 30s", "5m 03s", "42s"; never below "0s". */
export function remainingText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (h) return `${h}h ${two(m)}m ${two(s)}s`;
  if (m) return `${m}m ${two(s)}s`;
  return `${s}s`;
}

/** The message with every %time replaced by the time left. */
export const fillRestartMessage = (message: string, ms: number) => message.split("%time").join(remainingText(ms));
