// attackParts.ts — what a roll on targets says of the table's rules: the resources it takes from. For the attack pop-up and for
// attacks other programs send.
import type { Resource } from "@criticaltable/shared";

export const sameName = (a: string, b: string) => a.trim().normalize("NFC").toLowerCase() === b.trim().normalize("NFC").toLowerCase();
/** One resource, by id; one the system soaks first (Temp HP before HP) takes those before it along. */
export function takenFrom(usable: Resource[], hit: number | null, soak: string[]): number[] {
  const r = usable.find(x => x.id === hit), at = r ? soak.findIndex(n => sameName(n, r.name)) : -1;
  if (!r) return [];
  if (at < 0) return [r.id];
  return soak.slice(0, at + 1).map(n => usable.find(x => sameName(x.name, n))?.id).filter((id): id is number => id !== undefined);
}
