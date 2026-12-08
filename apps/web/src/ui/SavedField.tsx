// SavedField.tsx — a field that saves itself when you leave it or press Enter. While you type, what others change doesn't
// get in the way; afterwards it shows what was saved.
import { useEffect, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

/** The browser's own "change" (React's onChange is every keystroke). */
function useSaved<E extends HTMLInputElement | HTMLTextAreaElement>(value: string, save: (v: string) => void) {
  const ref = useRef<E>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const el = ref.current!;
    const changed = () => { setDraft(null); latest.current(el.value); };
    const left = () => setDraft(null);
    el.addEventListener("change", changed);
    el.addEventListener("blur", left);
    return () => { el.removeEventListener("change", changed); el.removeEventListener("blur", left); };
  }, []);
  return { ref, value: draft ?? value, onChange: (e: { target: { value: string } }) => setDraft(e.target.value) };
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onSave: (v: string) => void };
export function SavedInput({ value, onSave, ...input }: InputProps) {
  const field = useSaved<HTMLInputElement>(value, onSave);
  return <input {...input} {...field} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & { value: string; onSave: (v: string) => void };
export function SavedTextarea({ value, onSave, ...area }: AreaProps) {
  return <textarea {...area} {...useSaved<HTMLTextAreaElement>(value, onSave)} />;
}
