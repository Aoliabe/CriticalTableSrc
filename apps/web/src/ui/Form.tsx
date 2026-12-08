// Form.tsx — a form, its fields, and its button with the answer next to it.
import type { FormEvent, InputHTMLAttributes, ReactNode } from "react";
import { InlineNotice } from "./InlineNotice";
import type { Notice } from "./useAction";

type FormProps = {
  id?: string;
  className?: string;
  /** The button's text, or the buttons themselves (one of them of type "submit"). */
  submit: ReactNode;
  busy: boolean;
  notice: Notice | null;
  /** The fields, by their names. */
  onSubmit: (fields: FormData) => void;
  children: ReactNode;
};

export function Form({ id, className, submit, busy, notice, onSubmit, children }: FormProps) {
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmit(new FormData(e.currentTarget));
  };
  return (
    <form id={id} className={className} onSubmit={send}>
      {children}
      {typeof submit === "string" ? <button type="submit" disabled={busy}>{submit}</button> : submit}
      <InlineNotice notice={notice} />
    </form>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; id: string };

/** A labelled input; its name is its id. */
export function Field({ label, id, ...input }: FieldProps) {
  return <><label htmlFor={id}>{label}:</label>{" "}<input id={id} name={id} {...input} />{" "}</>;
}
