// TermsDialog.tsx — the terms of service in force, large. "I agree" only once they were read to the end.
// `required`: a new account, or terms that changed since they last agreed: it can't be closed, only agreed to (or log off).
import { useEffect, useRef, useState } from "react";
import { locale, useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { Modal } from "../../ui/Modal";
import { useAction } from "../../ui/useAction";
import { useLoad } from "../../ui/useLoad";

type Terms = { version: number; text: string; updatedAt: string; accepted: boolean };

export function TermsDialog({ required = false, onClose, onAccepted, logOff }: {
  required?: boolean; onClose: () => void; onAccepted: () => void; logOff?: () => void;
}) {
  const t = useT();
  const { data: terms, error, reload } = useLoad(() => api.get<Terms>("/api/terms"), []);
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(false);
  const { run, busy, notice } = useAction(async () => {
    try { await api.post("/api/terms/accept", { version: terms!.version }); }
    catch (err) { setRead(false); await reload(); throw err; }  // they changed meanwhile: the new ones, from the top
    onAccepted();
  }, err => err.message);

  // read to the end: scrolled to the bottom, or it all fits
  const check = () => {
    const el = box.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setRead(true);
  };
  useEffect(() => { box.current?.scrollTo(0, 0); check(); }, [terms?.version]);

  const close = required ? () => {} : onClose;
  const updated = terms && new Date(terms.updatedAt).toLocaleDateString(locale(), { dateStyle: "long" });
  return (
    <Modal label={t("terms.title")} onClose={close} className="modal-content terms-dialog">
      <h2 className="modal-title">{t("terms.title")}</h2>
      {required && <p className="terms-ask">{t("terms.ask")}</p>}
      {error && <p role="alert">{error.message}</p>}
      {terms && (
        <>
          <p className="terms-updated">{t("terms.updated", { date: updated! })}</p>
          <div ref={box} className="terms-text" tabIndex={0} onScroll={check}>{terms.text}</div>
          {!terms.accepted && !read && <p className="terms-hint">{t("terms.readToEnd")}</p>}
          {notice?.kind === "err" && <p role="alert" className="terms-error">{notice.text}</p>}
        </>
      )}
      <div className="modal-footer terms-buttons">
        {required
          ? logOff && <button type="button" className="grey-button" onClick={logOff}>{t("profile.logOff")}</button>
          : <button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button>}
        {terms?.accepted
          ? <span className="terms-done">{t("terms.accepted")}</span>
          : <button type="button" className="gold-button" disabled={!terms || !read || busy} onClick={() => void run()}>{t("terms.agree")}</button>}
      </div>
    </Modal>
  );
}
