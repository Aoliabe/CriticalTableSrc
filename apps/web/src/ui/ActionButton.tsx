// ActionButton.tsx — a button that does something: busy meanwhile, then says how it went, next to it.
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useT } from "../i18n/i18n";
import { InlineNotice } from "./InlineNotice";
import { useAction, type Notice } from "./useAction";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  act: () => Promise<Notice | void> | Notice | void;
  /** Asks first, in the button's place. */
  confirm?: { question: string; yes: string };
};

export function ActionButton({ act, confirm, children, disabled, ...button }: Props) {
  const { run, busy, notice } = useAction(async () => act(), err => err.message);
  const [asking, setAsking] = useState(false);

  if (asking)
    return <Confirm {...confirm!} compact={button.className?.includes("btn-compact")} onNo={() => setAsking(false)} onYes={() => { setAsking(false); void run(); }} />;
  return (
    <>
      <button type="button" {...button} disabled={disabled || busy} onClick={() => (confirm ? setAsking(true) : void run())}>
        {children}
      </button>
      <InlineNotice notice={notice} />
    </>
  );
}

type ConfirmProps = { question: ReactNode; yes: string; compact?: boolean; onYes: () => void; onNo: () => void };

/** "Are you sure?" inline. */
export function Confirm({ question, yes, compact, onYes, onNo }: ConfirmProps) {
  const t = useT();
  const size = compact ? " btn-compact" : "";           // as big as the button it stands for
  return (
    <span className="inline-confirm">
      <span>{question}</span>
      <button type="button" className={`red-button${size}`} autoFocus onClick={onYes}>{yes}</button>
      <button type="button" className={`grey-button${size}`} onClick={onNo}>{t("common.no")}</button>
    </span>
  );
}
