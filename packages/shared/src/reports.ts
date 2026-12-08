// reports.ts — why someone reports an asset. The page names each reason in the reader's language; the admin page sees the key.

export const REPORT_REASONS = ["spam", "nudity", "child", "hate", "violence", "harassment", "copyright", "scam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** Child sexual abuse or exploitation: reviewed first, and may be sent to NCMEC's CyberTipline. */
export const CHILD_ABUSE: ReportReason = "child";
export const REPORT_DETAILS_MAX = 1000;
