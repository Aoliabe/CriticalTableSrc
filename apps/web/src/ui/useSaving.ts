// useSaving.ts — fields that save themselves a moment after you stop typing; one save at a time, so an older one never comes last.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/i18n";

const SAVE_MS = 700;

/** `save`: sends the changes; `leaving`: the page is closing, but they must still get there. */
export function useSaving<C extends object>(save: (changes: C, leaving: boolean) => Promise<void>) {
  const [said, setSaid] = useState<"" | "saving" | "saved" | "notSaved">("");
  const waiting = useRef<C | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const busy = useRef(false);

  const run = useRef(async (_leaving?: boolean) => {});
  run.current = async (leaving = false) => {
    clearTimeout(timer.current);
    if (busy.current && !leaving) return;
    busy.current = true;
    while (waiting.current) {
      const changes = waiting.current;
      waiting.current = null;
      setSaid("saving");
      try {
        await save(changes, leaving);
        setSaid("saved");
      } catch {
        waiting.current = { ...changes, ...waiting.current as C | null };      // kept for the next try
        setSaid("notSaved");
        break;
      }
    }
    busy.current = false;
  };
  useEffect(() => {
    const leave = () => void run.current(true);
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); void run.current(); };
  }, []);

  return {
    /** in words: "Saving…" */
    said: said && t(`saving.${said}`),
    later(changes: Partial<C>) {
      waiting.current = { ...waiting.current, ...changes } as C;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void run.current(), SAVE_MS);
    },
    now: () => run.current(),
    /** nothing more to save: it's being deleted */
    forget() { waiting.current = null; clearTimeout(timer.current); },
  };
}
