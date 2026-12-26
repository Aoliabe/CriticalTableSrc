// copyText.ts — puts words in the clipboard, and what a button says about it.
import { t } from "../i18n/i18n";
import type { Notice } from "./useAction";

export async function copyText(text: string): Promise<Notice> {
  try { await navigator.clipboard.writeText(text); return { kind: "ok", text: t("gm.copied"), ms: 2500 }; }
  catch { return { kind: "info", text: t("gm.couldnTCopySelect") }; }
}
