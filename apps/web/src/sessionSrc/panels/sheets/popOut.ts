// popOut.ts — a window of the browser's own, for another screen: it looks as the page does, and goes away with it.

export type Box = { x: number; y: number; w: number; h: number };

/** As they're written; what they point to is beside the sheet, not the window. */
function rules(sheet: CSSStyleSheet): string {
  try {
    return Array.from(sheet.cssRules, r => r.cssText).join("\n")
      .replace(/url\("([./][^"]*)"\)/g, (_, u: string) => `url("${new URL(u, sheet.href ?? location.href).href}")`);
  } catch { return ""; }                                       // from another site
}

/** Null: the browser doesn't let it open. Only as an answer to a click. */
export function popOut(title: string, box: Box): Window | null {
  const win = window.open("", "", `popup,width=${Math.round(box.w)},height=${Math.round(box.h)},left=${Math.round(screenX + box.x)},top=${Math.round(screenY + box.y)}`);
  if (!win) return null;
  const doc = win.document;
  doc.open();
  doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body class="fw-alone"></body></html>');
  doc.close();
  doc.title = title;
  const look = doc.createElement("style");                     // the rules themselves: there's nothing to wait for
  look.textContent = Array.from(document.styleSheets, rules).join("\n");
  doc.head.append(look);
  return win;
}
