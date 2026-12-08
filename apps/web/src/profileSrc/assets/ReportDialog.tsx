// ReportDialog.tsx — reporting someone else's asset: why, a few words if you like, then thanks.
import { useState } from "react";
import { REPORT_DETAILS_MAX, REPORT_REASONS, type ReportReason } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import type { LibItem } from "../../shared/library";
import { InlineNotice } from "../../ui/InlineNotice";
import { Modal } from "../../ui/Modal";
import { useAction } from "../../ui/useAction";

export function ReportDialog({ asset, onClose }: { asset: LibItem; onClose: () => void }) {
  const t = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);
  const { run, busy, notice } = useAction(async () => {
    await api.post("/api/reports", { assetId: asset.asset_id, reason, details });
    setSent(true);
  }, err => err.message || t("report.failed"));

  return (
    <Modal label={t("report.title")} onClose={onClose} className="modal-content report-dialog">
      <h3 className="modal-title">{t("report.title")}</h3>
      {sent ? (
        <div className="report-thanks">
          <p className="report-big">{t("report.thanks")}</p>
          <p>{t("report.thanksMore")}</p>
          <button type="button" className="grey-button" autoFocus onClick={onClose}>{t("common.close")}</button>
        </div>
      ) : !reason ? (
        <>
          <p className="report-big">{t("report.why")}</p>
          <ul className="report-reasons">
            {REPORT_REASONS.map(r => (
              <li key={r}><button type="button" onClick={() => setReason(r)}>{t(`report.reason.${r}`)}<span aria-hidden="true">›</span></button></li>
            ))}
          </ul>
          <div className="modal-actions"><button type="button" className="grey-button" onClick={onClose}>{t("common.cancel")}</button></div>
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); void run(); }}>
          <p className="report-big">{t(`report.reason.${reason}`)}</p>
          {reason === "child" && <p className="report-warn">{t("report.childNote")}</p>}
          <label htmlFor="reportDetails">{t("report.details")}</label>
          <textarea id="reportDetails" rows={4} maxLength={REPORT_DETAILS_MAX} value={details} onChange={e => setDetails(e.target.value)} />
          <InlineNotice notice={notice} />
          <div className="modal-actions">
            <button type="button" className="grey-button" onClick={() => setReason(null)}>{t("report.back")}</button>
            <button type="submit" className="red-button" disabled={busy}>{t("report.send")}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
