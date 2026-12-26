// Looked.tsx — draws a JSON sheet's looks (shared/sheet/look.ts) the same everywhere a sheet is shown: the table, the profile, the
// workshop. A sheet that says nothing of them keeps the plain page, one section under the other.
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { FULL_WIDTH, hasLook, lookOf, type Room, type SectionLook, type SheetLook, type TextSize } from "../../shared/sheet/look";

type Looks = { look?: SheetLook; sections: { look?: SectionLook }[] };
type Drawn = Pick<HTMLAttributes<HTMLElement>, "className" | "style">;

/** A style with variables of our own in it. */
const css = (o: object) => o as CSSProperties;

const SIZE: Record<TextSize, string> = { small: "0.85em", normal: "1em", large: "1.15em", larger: "1.35em" };
const ROOM: Record<Room, string> = { none: "0", small: "4px 6px", normal: "8px 10px", large: "14px 18px" };
const GAP: Record<Room, string> = { none: "0", small: "6px", normal: "12px", large: "20px" };

/** The sheet's own element. */
export function sheetDrawn(sheet: Looks): Drawn {
  if (!hasLook(sheet)) return { className: "json-sheet" };
  // its name stands on the page, not on a section's background
  const { behind, text, title } = lookOf({ page: sheet.look?.page, text: sheet.look?.background ? undefined : sheet.look?.text, title: sheet.look?.background ? undefined : sheet.look?.title });
  return { className: "json-sheet json-looked", style: css({ "--sheet-text": text, "--sheet-title": title, "--sheet-behind": behind, "--sheet-gap": GAP[sheet.look?.gap ?? "normal"],
    color: text, ...(sheet.look?.page ? { background: behind } : {}) }) };
}

/** A section's element; without a section, the notes' (full width). */
export function sectionDrawn(sheet: Looks, own?: SectionLook, notes = false): Drawn {
  if (!hasLook(sheet)) return { className: "json-section" };
  const l = lookOf(sheet.look, notes ? { width: FULL_WIDTH } : own);
  return { className: "json-section", style: css({ "--sheet-text": l.text, "--sheet-title": l.title, "--sheet-line": l.border ?? "transparent",
    gridColumn: `span ${l.width}`, ...(l.rows > 1 ? { gridRow: `span ${l.rows}` } : {}), color: l.text, padding: ROOM[l.margin], fontSize: SIZE[l.size],
    ...(l.background ? { background: l.background } : {}), ...(l.border ? { borderColor: l.border } : { border: "none" }) }) };
}

/** The sections, side by side when the sheet says how wide they are. */
export const Sections = ({ of, children }: { of: Looks; children: ReactNode }) => (hasLook(of) ? <div className="json-grid">{children}</div> : <>{children}</>);
