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

export const onSelect = (watch: (now: string | null, before: string | null) => void) => { watchers.push(watch); };
