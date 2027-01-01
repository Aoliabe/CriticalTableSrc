// look.ts — how a character sheet written as JSON looks: colours, sizes, borders, and how wide each section is (twelfths of the
// sheet, so sections stand side by side). Kept in the sheet file as `look`: the sheet's own (what every section takes) and each
// section's differences. Only choices from here, never CSS: a sheet someone shares can't break the page it's shown on.
// Made in the sheet workshop's Layout tab; how to write one: docs/character-sheet-json.md. Drawn by ui/sheets/Looked.tsx.

export const TEXT_SIZES = ["small", "normal", "large", "larger"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
/** The room inside a section, and between them. */
export const ROOMS = ["none", "small", "normal", "large"] as const;
export type Room = (typeof ROOMS)[number];
export const MIN_WIDTH = 3, FULL_WIDTH = 12, MAX_ROWS = 6;

export type SectionLook = {
  /** twelfths of the sheet's width, 3 to 12 (narrow windows show every section full width) */
  width?: number;
  /** rows of sections it stands beside, 1 to 6: a tall one, with shorter ones stacked next to it */
  rows?: number;
  /** colours, "#rrggbb" */
  background?: string; text?: string; title?: string;
  size?: TextSize; margin?: Room;
  /** false: none; a colour: that one; true: the usual one, where the sheet says otherwise */
  border?: boolean | string;
};
/** The sheet's: what its sections take, unless they say otherwise; `page`: the colour behind them; `gap`: the room between them. */
export type SheetLook = Omit<SectionLook, "rows"> & { page?: string; gap?: Room };
/** Every field each may have, as it's written in the file. */
export const SECTION_LOOK_KEYS = ["width", "rows", "background", "text", "title", "size", "margin", "border"] as const satisfies readonly (keyof SectionLook)[];
export const SHEET_LOOK_KEYS = ["width", "background", "text", "title", "size", "margin", "border", "page", "gap"] as const satisfies readonly (keyof SheetLook)[];

/** What a sheet looks like where nothing is said. */
export const PLAIN = { page: "#1a1a1a", text: "#eeeeee", dark: "#1a1a1a", title: "#e0b84c", border: "#444444" };

/** A colour as it's kept ("#abc" → "#aabbcc"); nothing for what isn't one. */
export function colour(v: unknown): string | undefined {
  const m = typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return undefined;
  const h = m[1]!.toLowerCase();
  return `#${h.length === 3 ? [...h].map(c => c + c).join("") : h}`;
}
const oneOf = <T extends string>(list: readonly T[], v: unknown) => list.find(x => x === v);
const whole = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : undefined);
/** Without the fields that hold nothing; nothing at all when none does. */
function filledIn<T extends object>(o: T): T | undefined {
  const kept = Object.entries(o).filter(([, v]) => v !== undefined);
  return kept.length ? Object.fromEntries(kept) as T : undefined;
}

export function cleanSectionLook(raw: unknown): SectionLook | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  return filledIn<SectionLook>({
    width: whole(r.width, MIN_WIDTH, FULL_WIDTH), rows: whole(r.rows, 1, MAX_ROWS),
    background: colour(r.background), text: colour(r.text), title: colour(r.title),
    size: oneOf(TEXT_SIZES, r.size), margin: oneOf(ROOMS, r.margin),
    border: typeof r.border === "boolean" ? r.border : colour(r.border),
  });
}
export function cleanSheetLook(raw: unknown): SheetLook | undefined {
  const own = cleanSectionLook(raw);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const { rows: _, ...rest } = own ?? {}, r = raw as Record<string, unknown>;
  return filledIn<SheetLook>({ ...rest, page: colour(r.page), gap: oneOf(ROOMS, r.gap) });
}

/** Whether a sheet says anything of its looks (one that doesn't is drawn as sheets always were). */
export const hasLook = (sheet: { look?: SheetLook; sections: { look?: SectionLook }[] }) => !!sheet.look || sheet.sections.some(s => s.look);

// ---------------------------------------------------------------- colours that can be read
/** How bright a colour is to the eye, 0 to 1 (WCAG's relative luminance). */
function brightness(c: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const x = parseInt(c.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
/** How far apart two colours are to the eye, 1 (the same) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [x, y] = [brightness(a), brightness(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Text under this on its background is hard to read (WCAG AA). */
export const READABLE = 4.5;

/** A section's looks worked out: its own, else the sheet's, else the usual ones. Text and title not chosen are the usual ones, or
 *  what can be read where the background is too close to them. */
export function lookOf(sheet: SheetLook | undefined, own?: SectionLook) {
  const all: SectionLook & SheetLook = { ...sheet, ...own };
  const behind = all.background ?? all.page ?? PLAIN.page;
  const text = all.text ?? (contrast(PLAIN.text, behind) >= contrast(PLAIN.dark, behind) ? PLAIN.text : PLAIN.dark);
  const title = all.title ?? (contrast(PLAIN.title, behind) >= 3 ? PLAIN.title : text);
  return {
    width: all.width ?? FULL_WIDTH, rows: own?.rows ?? 1, behind, background: all.background, text, title,
    size: all.size ?? "normal", margin: all.margin ?? "normal",
    border: all.border === false ? undefined : typeof all.border === "string" ? all.border : PLAIN.border,
    /** a colour chosen that can't be read well on its background */
    faint: contrast(text, behind) < READABLE || contrast(title, behind) < 3,
  };
}
