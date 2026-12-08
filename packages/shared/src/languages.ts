// languages.ts — the languages the site speaks; English is the source and the fallback.
export const LANGUAGES = ["en", "pt"] as const;
export type Language = (typeof LANGUAGES)[number];
export const isLanguage = (v: unknown): v is Language => typeof v === "string" && (LANGUAGES as readonly string[]).includes(v);

/** The longest terms of service the admin page takes. */
export const TERMS_MAX = 100_000;
