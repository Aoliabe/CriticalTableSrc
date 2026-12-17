// effectTargets.ts — how the effect editor groups the rolls an effect may change: one section per action list (System -> Actions)
// that holds sheet rolls ("Perícias", "Teste de Ataque"), each with an "All" row (the list's name: it follows the list as it changes)
// and its options; then the sheet rolls no list has. The turn list's options are turn parts, edited in their own rows.
import type { ActionList } from "@criticaltable/shared";

export type RollSection = { list: string; options: { name: string; missing: boolean }[] };

const low = (x: string) => x.trim().toLowerCase();

/** `rollables`: what the sheets show; `used`: what the effect already changes. A list shows when it holds a sheet roll or the effect
 *  uses it (every list but the turn list while no sheet is read); `missing` marks an option no sheet has, which nothing would reach. */
export function rollSections(lists: readonly ActionList[], turnList: string, rollables: readonly string[], used: readonly string[]): { sections: RollSection[]; others: string[] } {
  const rolls = new Set(rollables.map(low)), mine = new Set(used.map(low));
  const sections = lists
    .filter(l => l.options.length && low(l.name) !== low(turnList)
      && (!rolls.size || mine.has(low(l.name)) || l.options.some(o => rolls.has(low(o.name)) || mine.has(low(o.name)))))
    .map(l => ({ list: l.name, options: l.options.map(o => ({ name: o.name, missing: rolls.size > 0 && !rolls.has(low(o.name)) })) }));
  const listed = new Set(sections.flatMap(s => [low(s.list), ...s.options.map(o => low(o.name))]));
  const others = [...new Map([...rollables, ...used].filter(n => n.trim() && !listed.has(low(n))).map(n => [low(n), n] as const)).values()]
    .sort((a, b) => a.localeCompare(b));
  return { sections, others };
}
