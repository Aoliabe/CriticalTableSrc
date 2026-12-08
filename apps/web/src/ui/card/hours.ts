// hours.ts — the week of a card: 168 hours in UTC, Sunday 00:00 first; people see it in their own time.
import { WEEK_HOURS } from "@criticaltable/shared";
import { locale } from "../../i18n/i18n";

/** Hours ahead of UTC here (whole hours; half-hour zones round). */
export const offset = () => Math.round(-new Date().getTimezoneOffset() / 60);
/** Where this local day and hour is kept. */
export const utcIndex = (day: number, hour: number) => (((day * 24 + hour - offset()) % WEEK_HOURS) + WEEK_HOURS) % WEEK_HOURS;
/** Short day names, Sunday first. */
export const dayNames = () =>
  [0, 1, 2, 3, 4, 5, 6].map(d => new Intl.DateTimeFormat(locale(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + d))));
export const empty = () => "0".repeat(WEEK_HOURS);
