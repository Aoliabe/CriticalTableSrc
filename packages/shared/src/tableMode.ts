// tableMode.ts — light tables (one map, tokens, chat, resources: nothing else for the master to set up) and full tables.
// A light table may become full at any time; a full table never becomes light.
export const TABLE_MODES = ["full", "light"] as const;
export type TableMode = (typeof TABLE_MODES)[number];

/** What a request or a row says, or "full" (every table before light tables existed). */
export const modeOf = (raw: unknown): TableMode => (raw === "light" ? "light" : "full");

export const isLightTable = (mode: unknown): boolean => mode === "light";
