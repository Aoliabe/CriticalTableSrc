// useAction.ts — something that takes a moment (asking the backend): one at a time, and what to tell people about it.
import { useEffect, useRef, useState } from "react";
import type { NoticeKind } from "../shared/notice";

export type Notice = { text: string; kind: NoticeKind; /** hidden after this long; 0 = stays */ ms?: number };

/**
 * `work` may return a notice to show; when it throws, `explain` says what to show.
 * While it runs `busy` is true, and running it again does nothing.
 */
export function useAction<A extends unknown[]>(work: (...args: A) => Promise<Notice | void>, explain: (err: Error) => string) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    const ms = notice?.ms ?? 6000;
    if (!notice || !ms) return;
    const t = setTimeout(() => setNotice(null), ms);
    return () => clearTimeout(t);
  }, [notice]);

  async function run(...args: A) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const said = await work(...args);
      if (said) setNotice(said);
    } catch (err) {
      setNotice({ kind: "err", text: explain(err as Error) });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { run, busy, notice, setNotice };
}
