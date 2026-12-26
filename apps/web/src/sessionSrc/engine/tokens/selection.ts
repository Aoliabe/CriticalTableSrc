// selection.ts — which token is selected (only on this screen).
let selected: string | null = null;
const watchers: ((now: string | null, before: string | null) => void)[] = [];

export const selectedToken = () => selected;

export function select(id: string | null) {
  if (id === selected) return;
  const before = selected;
  selected = id;
  for (const w of watchers) w(id, before);
}

/** Answers with what stops it. */
export const onSelect = (watch: (now: string | null, before: string | null) => void) => {
  watchers.push(watch);
  return () => { const i = watchers.indexOf(watch); if (i >= 0) watchers.splice(i, 1); };
};
