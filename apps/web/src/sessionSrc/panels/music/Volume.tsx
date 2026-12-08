import { useEffect, useRef, useState } from "react";

type Props = { label: string; value: number; /** 0 to 1 */ onChange: (v: number) => void; /** only tells now and then, and where it's left */ late?: boolean };

export function Volume({ label, value, onChange, late }: Props) {
  const [held, setHeld] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (!timer.current) setHeld(null); }, [value]);        // told, or changed by someone else

  function change(v: number) {
    if (!late) return onChange(v);
    setHeld(v);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; latest.current(v); }, 150);
  }
  const shown = Math.round((held ?? value) * 100);
  return (
    <label className="volume">
      <span>{label}</span>
      <input type="range" min={0} max={100} value={shown} aria-label={label} onChange={e => change(Number(e.target.value) / 100)} />
      <output>{shown}</output>
    </label>
  );
}
