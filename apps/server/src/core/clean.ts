// clean.ts — turning what people send into values we can trust.

/** A positive whole number, or null. */
export const idOf = (v: unknown) => {
  const n = typeof v === "number" || typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Text as it was sent, or "" for anything else. */
export const textOf = (v: unknown) => (typeof v === "string" ? v : "");

const plain = (v: unknown) => (v === null || typeof v === "object" ? "" : String(v ?? ""));

/** One line of text: no line breaks or control characters. */
export const oneLine = (v: unknown, max: number) => plain(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/** The name of something: one line, without < and >. */
export const nameLine = (v: unknown, max: number) => plain(v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);

export type Page = { page: number; limit: number; offset: number };
/** Which part of a list was asked for; anything odd becomes the first page. */
export function pageOf(q: { page?: unknown; limit?: unknown } | undefined, max = 50): Page {
  const whole = (v: unknown, fallback: number) => Math.floor(Number(v)) || fallback;
  const page = Math.min(1e6, Math.max(1, whole(q?.page, 1)));
  const limit = Math.min(max, Math.max(1, whole(q?.limit, 10)));
  return { page, limit, offset: (page - 1) * limit };
}
