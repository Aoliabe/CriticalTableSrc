// InlineNotice.tsx — a short message next to what caused it (looks like shared/notice.ts).
import type { Notice } from "./useAction";

export function InlineNotice({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <span className="inline-notice" role={notice.kind === "err" ? "alert" : "status"} data-kind={notice.kind}>
      {notice.text}
    </span>
  );
}
