// EffectsSection.tsx — Game master panel → System → Effects: this table's effects, each a name and what it adds to or takes from
// some of the rolls its sheets show. Kept with the table (and in its saved systems); an effects or system file can be brought in.
import { useEffect, useId, useMemo, useState } from "react";
import { type EffectMod, sidedRange, cleanSymbol, SYMBOL_MAX, cleanWords, EFFECT_WORDS, HOLDS, type Hold, RULE_LIMITS, cleanSystem, type TargetRule, DURATION, EFFECT_LIFE, TURN_DICE, EFFECT_RES, FORMULA, LIMITS, adds, cleanEffectLight, cleanEffectVision, LIGHTS, LIGHT_LIMITS, MOST_VISION, type Light, cleanEffectSize, tokenSizes, cleanEffectValue, isUntil, refText, valueText, type EffectRes, type EffectResWhen, type EffectValue, partOf, MAX_TURN_PARTS, cleanTurnChanges, countedParts, turnPlan, type TurnChange, type TurnPlan, withEffects, TABLE_EFFECTS, cleanParams, EFFECT_PARAMS, type TableEffect, EFFECT_TRIGGERS, EFFECT_WHEN, type EffectTrigger, type EffectWhen, cleanMath } from "@criticaltable/shared";
import { newId, rollableNames, type Effect } from "../../../shared/effectsBook";
import { rollSections } from "../../../shared/effectTargets";
import { FindBox, nameHas } from "../../../ui/FindBox";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { InlineNotice } from "../../../ui/InlineNotice";
import { SavedInput } from "../../../ui/SavedField";
import { useAction, type Notice } from "../../../ui/useAction";
import { Section } from "../drawer/Section";
import { WARM, lastsText } from "../../../shared/effectText";
import { readBook } from "./effectsFile";
import { readFromLibrary } from "./systemRead";
import { t } from "../../../i18n/i18n";
import { useSystem, type SystemSource } from "./systemSource";
import { partName } from "../../../shared/turnWords";
import { modText } from "../../../shared/effectMods";
import { RuleCard } from "./TargetRulesForm";

const LIGHT_NAMES = { normal: "gm.normalLight", twilight: "gm.twilight", dark: "gm.darkness" } as const satisfies Record<Light, string>;
const same = (a: string, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
/** An effect's damage rules (System -> Damage) are kept with the table's, by its name: saved, they take the place of those of its old name.
 *  What every critical puts on (System -> Rolls) follows the new name too. */
function saveRules(source: SystemSource, was: string, now: string, rules: TargetRule[]) {
  const system = source.get().system, tg = system.targets;
  const kept = tg.rules.filter(r => !same(r.name, was)), mine = rules.map(r => ({ ...r, name: now }));
  if (!was && !mine.length) return;
  const criticals = { ...system.criticals, puts: system.criticals.puts.map(p => (same(p.name, was) ? { ...p, name: now } : p)) };
  source.setSystem(cleanSystem({ ...system, criticals, targets: { ...tg, rules: [...kept, ...mine].slice(0, RULE_LIMITS.rules) } }));
}

/** An effect's change that adds a number to a roll, ticked in the lists below. */
const isPlain = (m: EffectMod) => !m.type && !m.set && !m.luck;
/** Its other changes, a row each: advantage or disadvantage on its own rolls, or on the attacks at it, or damage those add, or a number set. */
const OTHER_HOWS = ["better", "worse", "at.better", "at.worse", "at.damage", "set"] as const;
type OtherHow = (typeof OTHER_HOWS)[number];
type OtherRow = { rollable: string; how: OtherHow; value: string; /** the damage's type */ type?: string; /** only the attacks of whoever put it on */ mine?: boolean };
const signed = (v: EffectValue) => valueText(v).replace(/^-/, "−");
/** "+1 Actions", "Moves = 0" */
const turnText = (plan: TurnPlan) => (c: TurnChange) => c.set ? t("effects.turnSetShort", { part: partName(plan, c.part), n: c.value < 0 ? "∞" : c.value }) : `${c.value > 0 ? "+" : "−"}${Math.abs(c.value)} ${partName(plan, c.part)}`;
/** A resource's row in the form: a bar has one for what it has now and one for its most; anything else, one. */
type Part = "now" | "max" | "";
const resKey = (name: string, part: Part) => `${part}:${name}`;

/** A value's box: typing % offers the caster's values (resources, then sheet rolls) to finish the formula with. */
function ValueInput({ names, value, label, onChange }: { names: string[]; value: string; label: string; onChange: (v: string) => void }) {
  const id = useId(), at = /%(\{[^}]*|[\p{L}\p{N}_]*)$/u.exec(value);
  return (
    <>
      <input className="session-input-text" maxLength={FORMULA.text} aria-label={label} placeholder={t("effects.valueHolder")} title={value}
             list={at ? id : undefined} value={value} onChange={e => onChange(e.target.value)} />
      {at && <datalist id={id}>{names.map(n => <option key={n} value={value.slice(0, at.index) + refText(n)} />)}</datalist>}
    </>
  );
}

/** What a loss or a heal written with dice comes to, when it isn't plain to see: "-1d6+3" takes 4 to 9 (never less than 0). */
function SidedRange({ value }: { value: string }) {
  const v = cleanEffectValue(value, EFFECT_RES.value), range = v !== null && /d\d+[+-]/i.test(value.replace(/\s/g, "")) ? sidedRange(v) : null;
  return range && <small className="effect-range">{t(adds(v!) ? "effects.gives" : "effects.takes", range)}</small>;
}

export function EffectsSection() {
  return (
    <>
      <Section id="system-effects" title={t("gm.effects")}>
        <Effects />
      </Section>
      <Section id="system-holds" title={t("gm.holds")}>
        <Holds />
      </Section>
    </>
  );
}

/** The ways a caster keeps an action going (concentration, sustained): how many at once, what one more does, whether falling ends them. */
function Holds() {
  const { system, setSystem } = useSystem(), holds = system.holds;
  const save = (next: Hold[]) => setSystem(cleanSystem({ ...system, holds: next }));
  const put = (i: number, patch: Partial<Hold>) => save(holds.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  const add = () => { let n = holds.length + 1; while (holds.some(h => same(h.name, t("gm.holds.new", { n })))) n++; save([...holds, { name: t("gm.holds.new", { n }), max: 1, over: "oldest" }]); };
  return (
    <div className="system-form holds">
      <p className="drawer-hint">{t("gm.holds.hint")}</p>
      {holds.map((h, i) => (
        <div key={i} className="hold-row">
          <SavedInput className="session-input-text" maxLength={40} aria-label={t("gm.holds.name")} value={h.name} onSave={v => { if (v.trim()) put(i, { name: v }); }} />
          <label title={t("gm.holds.max.hint")}>{t("gm.holds.max")}
            <SavedInput type="number" className="session-input-text actions-num" min={0} max={HOLDS.max} aria-label={t("gm.holds.max")} value={String(h.max)} onSave={v => put(i, { max: Number(v) })} />
          </label>
          {h.max > 0 && (
            <label>{t("gm.holds.over")}
              <select className="select-dropdown" aria-label={t("gm.holds.over")} value={h.over} onChange={e => put(i, { over: e.target.value as Hold["over"] })}>
                <option value="oldest">{t("gm.holds.over.oldest")}</option>
                <option value="refuse">{t("gm.holds.over.refuse")}</option>
              </select>
            </label>
          )}
          <label className="gp-check"><input type="checkbox" checked={!!h.down} onChange={e => put(i, { down: e.target.checked || undefined })} /> {t("gm.holds.down")}</label>
          <button type="button" className="grey-button" onClick={() => save(holds.filter((_, j) => j !== i))}>{t("common.remove")}</button>
        </div>
      ))}
      {holds.length < HOLDS.count && <button type="button" className="grey-button" onClick={add}>+ {t("gm.holds.add")}</button>}
    </div>
  );
}

/** The table's effects as the form edits them: an id each, by place. */
const withIds = (list: TableEffect[]): Effect[] => list.map((e, i) => ({ id: `e${i}`, ...e }));
const plainOf = ({ id: _id, ...e }: Effect): TableEffect => e;

function Effects() {
  const source = useSystem(), { setEffects } = source, list = source.system.effects, rules = source.system.targets.rules;
  const plan = useMemo(() => turnPlan(source.system.turns, source.system.actions), [source.system.turns, source.system.actions]);
  const all = useMemo(() => withIds(list), [list]);
  const [editing, setEditing] = useState<Effect | null>(null);
  const [find, setFind] = useState(""), [sure, setSure] = useState(false);
  const [rollables, setRollables] = useState<string[]>([]);
  useEffect(() => {
    Promise.all([source.rollables(r => rollableNames(r, name => t("effects.damageOf", { name }))), source.numbers()])
      .then(([rolls, numbers]) => setRollables([...rolls, ...numbers]), err => console.warn("The table's sheets:", err));
  }, [source.rollables, source.numbers]);
  const known = useMemo(() => [...new Set(list.flatMap(e => e.mods.flatMap(m => (m.at ? [] : [m.rollable]))))], [list]);   // what the other effects change
  const { run, busy, notice } = useAction(async (work: () => Promise<string | void>) => {
    const said = await work();
    if (said) return { kind: "ok", text: said };
  }, err => err.message || t("effects.couldNotSave"));
  const put = (next: Effect[]) => setEffects(next.map(plainOf));

  if (editing) return (
    <EffectForm effect={editing} rollables={rollables} known={known} others={all.filter(e => e.id !== editing.id).map(e => e.name)} busy={busy} notice={notice}
                onCancel={() => setEditing(null)}
                onSave={(e, rules) => run(async () => {
                  const now = withIds(source.get().system.effects), at = now.findIndex(x => x.id === e.id && x.name.toLowerCase() === editing.name.toLowerCase());
                  await put(at < 0 ? [...now, e] : now.map((x, i) => (i === at ? e : x)));
                  saveRules(source, editing.name, e.name, rules);
                  setEditing(null);
                })} />
  );
  const shown = all.filter(e => nameHas(e.name, find));
  return (
    <div className="system-form effects">
      <LibraryRow kinds={["json"]} onPick={async (id, title) => {
        await run(async () => {
          const from = (await readBook(id).catch(() => null))?.effects ?? (await readFromLibrary(id, title)).effects;
          if (!from.length) throw new Error(t("effects.notEffectsFile"));
          const now = source.get().system.effects, had = new Set(now.map(e => e.name.toLowerCase()));
          await setEffects(withEffects(now, from.map(e => plainOf({ ...e, id: "" }))));
          return t("effects.broughtIn", { n: from.filter(e => !had.has(e.name.toLowerCase())).length });
        });
      }} />
      {/* on top: some systems bring hundreds of effects */}
      <div className="effects-foot">
        <button type="button" className="gold-button" disabled={busy || all.length >= TABLE_EFFECTS.effects} onClick={() => setEditing({ id: newId(), name: "", mods: [] })}>{t("effects.new")}</button>
        {all.length > 1 && !sure && <button type="button" className="grey-button" disabled={busy} onClick={() => setSure(true)}>{t("effects.removeAll")}</button>}
      </div>
      {sure && (
        <div className="effects-foot">
          <span>{t("effects.removeAllAsk", { n: all.length })}</span>
          <span>
            <button type="button" className="grey-button" onClick={() => setSure(false)}>{t("common.cancel")}</button>{" "}
            <button type="button" className="red-button" disabled={busy} onClick={() => run(async () => { setSure(false); await put([]); })}>{t("effects.removeAll")}</button>
          </span>
        </div>
      )}
      {all.length > 5 && <FindBox value={find} onChange={setFind} />}
      {!all.length && <p className="drawer-hint">{t("effects.none")}</p>}
      {all.length > 0 && !shown.length && <p className="drawer-hint">{t("lists.noneFound")}</p>}
      {shown.map(e => (
        <div key={e.id} className="effect-row">
          <span className="effect-name">
            <strong>{e.symbol && `${e.symbol} `}{e.name}</strong>
            <small title={e.mods.map(modText).join(", ")}>{[   // what it changes: on hover, and in Edit
              e.duration && lastsText(e.duration),
              e.mods.length > 0 && t("effects.changesRolls", { n: e.mods.length }),
              ...(e.res ?? []).map(r => t(r.when === "turn" ? "effects.resTurn" : "effects.resWhile", { value: signed(r.value), name: r.part === "max" ? t("effects.maxOf", { name: r.resource }) : r.resource }) + (r.type ? ` (${r.type})` : "")),
              e.spent && t("effects.spentShort"), e.light && `${e.light.level === "dark" ? "🌑" : "💡"} ${t(e.light.level === "normal" ? "gm.normalLight" : e.light.level === "twilight" ? "gm.twilight" : "gm.darkness")} ${e.light.range}${e.light.strength ? ` (${t("effects.lightStrength")} ${e.light.strength})` : ""}`, e.vision && `👁 ${LIGHTS.filter(l => e.vision![l]).map(l => `${t(LIGHT_NAMES[l])} ${e.vision![l]}`).join(", ")}`, e.size !== undefined && `${t("effects.size")}: ${typeof e.size === "number" ? signed(e.size) : e.size}`, ...(e.turn ?? []).map(turnText(plan)),
              e.self && t("effects.selfShort", { name: e.self }),
              rules.some(r => same(r.name, e.name)) && t("effects.rulesShort", { n: rules.filter(r => same(r.name, e.name)).length }), e.group && t("effects.groupShort", { name: e.group }),
              e.includes?.length && t("effects.includesShort", { names: e.includes.join(", ") }), e.repeat && t("effects.repeatShort", { name: e.repeat }),
              e.tags?.length && t("effects.tagsShort", { names: e.tags.join(", ") }), e.immune?.length && t("effects.immuneShort", { names: e.immune.join(", ") }),
              e.turnRoll && (e.turnRoll.ends === undefined ? t("effects.turnRollShort", { dice: e.turnRoll.dice }) : t("effects.turnRollEndsShort", { dice: e.turnRoll.dice, n: e.turnRoll.ends })),
              e.miss?.by && t("effects.missByShort", { n: e.miss.by }), e.miss?.at && t("effects.missAtShort", { n: e.miss.at }),
              e.count && t("effects.countShort", { name: e.count }), e.on?.length && t("effects.onShort", { n: e.on.length }),
            ].filter(Boolean).join(", ")}</small>
          </span>
          <button type="button" className="grey-button" disabled={busy} onClick={() => setEditing(e)}>{t("characters.editShort")}</button>
          <button type="button" className="grey-button" disabled={busy} onClick={() => run(async () => { await put(all.filter(x => x !== e)); })}>{t("common.remove")}</button>
        </div>
      ))}
      <InlineNotice notice={notice} />
    </div>
  );
}

function EffectForm({ effect, rollables, known, others, busy, notice, onSave, onCancel }: {
  effect: Effect; rollables: string[]; known: string[]; others: string[]; busy: boolean; notice: Notice | null; onSave: (e: Effect, rules: TargetRule[]) => void; onCancel: () => void;
}) {
  // the damage rules a token follows while it has this effect (System -> Damage), and the group of effects it doesn't stack with
  const { system, resources, unit } = useSystem();
  const [rules, setRules] = useState<TargetRule[]>(() => system.targets.rules.filter(r => same(r.name, effect.name)));
  const [group, setGroup] = useState(effect.group ?? ""), groups = [...new Set(system.effects.flatMap(e => (e.group ? [e.group] : [])))].join("\n");
  const [name, setName] = useState(effect.name), [symbol, setSymbol] = useState(effect.symbol ?? ""), [search, setSearch] = useState("");
  // what it brings along, what it turns into when put on again, its roll each turn, its miss chances
  const [includes, setIncludes] = useState((effect.includes ?? []).join(", ")), [repeat, setRepeat] = useState(effect.repeat ?? "");
  const [rollDice, setRollDice] = useState(effect.turnRoll?.dice ?? ""), [rollEnds, setRollEnds] = useState(effect.turnRoll?.ends === undefined ? "" : String(effect.turnRoll.ends));
  // its parameters, %Name in its values: "Bônus: 2, Dados" (the action casting it passes them; else the caster's sheet, else the default)
  const [params, setParams] = useState((effect.params ?? []).map(p => (p.text !== undefined ? `${p.name}: ${p.text.replace(/\s*,\s*/g, " / ")}` : p.default === undefined ? p.name : `${p.name}: ${p.default}`)).join(", "));
  const [missBy, setMissBy] = useState(effect.miss?.by ? String(effect.miss.by) : ""), [missAt, setMissAt] = useState(effect.miss?.at ? String(effect.miss.at) : "");
  // the parameter it counts (+/− on the token, ends at 0 unless kept), and what it does when its bearer is hit, missed, or starts a turn
  // (its number parameters: one of words, "Elemento: fogo", is neither counted nor checked)
  const wordNames = params.split(",").filter(x => { const d = x.split(":")[1]?.trim(); return !!d && !Number.isFinite(Number(d)); }).map(x => (x.split(":")[0] ?? "").trim()).filter(Boolean);
  const paramNames = params.split(",").filter(x => { const d = x.split(":")[1]?.trim(); return !d || Number.isFinite(Number(d)); }).map(x => (x.split(":")[0] ?? "").trim()).filter(Boolean);
  const [count, setCount] = useState(effect.count ?? ""), [step, setStep] = useState(effect.step ? String(effect.step) : ""), [keep, setKeep] = useState(!!effect.keep);
  type TrigRow = { when: EffectWhen; count: string; put: string; remove: string; end: boolean; if: string; save: string; dc: string; made: boolean };
  // what others call it by, and what it keeps off its bearer (names or tags)
  const [tags, setTags] = useState((effect.tags ?? []).join(", ")), [immune, setImmune] = useState((effect.immune ?? []).join(", "));
  const words = [...new Set(system.effects.flatMap(e => [e.name, ...(e.tags ?? [])]))].join("\n");
  const [trigs, setTrigs] = useState<TrigRow[]>(() => (effect.on ?? []).map(x => ({ when: x.when, count: x.count ? String(x.count) : "", put: x.put ?? "", remove: (x.remove ?? []).join(", "), end: !!x.end, if: x.if ?? "", save: x.save?.name ?? "", dc: x.save?.dc ?? "", made: !!x.save?.made })));
  const trig = (i: number, patch: Partial<TrigRow>) => setTrigs(all => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(effect.mods.filter(isPlain).map(m => [m.rollable, String(m.value)])));
  const [on, setOn] = useState<Set<string>>(() => new Set(effect.mods.filter(isPlain).map(m => m.rollable)));
  // damage of its own type it adds to its bearer's attacks ("+1d6 Fire")
  const [extras, setExtras] = useState(() => effect.mods.flatMap(m => (m.type && !m.at ? [{ rollable: m.rollable, value: String(m.value), type: m.type }] : [])));
  const extra = (i: number, patch: Partial<(typeof extras)[number]>) => { setExtras(all => all.map((x, j) => (j === i ? { ...x, ...patch } : x))); setWrong(null); };
  // what isn't a number added: a roll made better or worse, the attacks at its bearer, a number set
  const [otherRows, setOtherRows] = useState<OtherRow[]>(() => effect.mods.flatMap((m): OtherRow[] => (m.luck ? [{ rollable: m.rollable, how: `${m.at ? "at." : ""}${m.luck}` as OtherHow, value: "", mine: m.mine }] : m.at ? [{ rollable: m.rollable, how: "at.damage", value: String(m.value), type: m.type, mine: m.mine }] : m.set ? [{ rollable: m.rollable, how: "set", value: String(m.value) }] : [])));
  const other = (i: number, patch: Partial<OtherRow>) => { setOtherRows(all => all.map((x, j) => (j === i ? { ...x, ...patch } : x))); setWrong(null); };
  const damageKinds = [...new Set([...system.targets.types, ...system.targets.elements, ...wordNames.map(refText), ...extras.map(x => x.type), ...effect.mods.flatMap(m => m.type ?? [])])];
  const [wrong, setWrong] = useState<string | null>(null);
  const [until, setUntil] = useState(isUntil(effect.duration) ? effect.duration : "");
  const [duration, setDuration] = useState(isUntil(effect.duration) ? "" : effect.duration ?? "");
  // the system's resources (HP, Defense…): each on or off, with its value and when it acts; a bar is two of them, what it has now and its most
  type ResRow = { value: string; when: EffectResWhen; /** what it takes each turn is damage of this type */ type?: string };
  const isBar = (name: string) => resources.find(r => r.name.toLowerCase() === name.toLowerCase())?.kind === "bar";
  const [res, setRes] = useState<Record<string, ResRow>>(() => {
    const out: Record<string, ResRow> = {};
    for (const r of effect.res ?? []) {
      const p = partOf(r), parts: Part[] = !isBar(r.resource) ? [""] : p === "both" ? ["now", "max"] : [p];
      for (const part of parts) out[resKey(r.resource, part)] ??= { value: String(r.value), when: r.when, ...(r.type ? { type: r.type } : {}) };
    }
    return out;
  });
  const [spent, setSpent] = useState(!!effect.spent);
  // the light it gives its bearer, around them (a torch, a light spell)
  const [lightLevel, setLightLevel] = useState<"" | "normal" | "twilight" | "dark">(effect.light?.level ?? ""), [lightRange, setLightRange] = useState(String(effect.light?.range ?? ""));
  const [lightColor, setLightColor] = useState(effect.light?.color ?? ""), [lightStrength, setLightStrength] = useState(String(effect.light?.strength ?? ""));
  // how far its bearer sees at least, in each light
  const [vision, setVision] = useState<Record<Light, string>>({ normal: String(effect.vision?.normal ?? ""), twilight: String(effect.vision?.twilight ?? ""), dark: String(effect.vision?.dark ?? "") });
  const [size, setSize] = useState(typeof effect.size === "number" ? signed(effect.size) : effect.size ?? "");      // a size's name, or steps
  // its "each turn" changes: at the end of its bearer's turn, or at the start
  const [start, setStart] = useState(!!effect.start), eachTurn = Object.values(res).some(r => r.when === "turn");
  // an effect it puts on its caster too (a trade-off)
  const [self, setSelf] = useState(effect.self ?? "");
  // what it changes in its bearer's turn: each part added to (±n) or set (= n)
  type TurnRow = { how: "" | "add" | "set"; value: string };
  // the turn's parts (the built-in ones, or the turn list's options), and any other the effect already changes
  const plan = useMemo(() => turnPlan(system.turns, system.actions), [system.turns, system.actions]);
  const parts = useMemo(() => [...new Set([...countedParts(plan).map(p => p.id), ...(effect.turn ?? []).map(c => c.part)])], [plan, effect]);
  const [turn, setTurn] = useState<Record<string, TurnRow>>(() => Object.fromEntries((effect.turn ?? []).map(c => [c.part, { how: c.set ? "set" : "add", value: String(c.value) }])));
  const rowOf = (p: string): TurnRow => turn[p] ?? { how: "", value: "" };
  const turnRow = (p: string, patch: Partial<TurnRow>) => setTurn(s => ({ ...s, [p]: { ...rowOf(p), ...patch } }));
  const resNames = useMemo(() => [...new Set([...resources.map(r => r.name), ...(effect.res ?? []).map(r => r.resource)])], [resources, effect]);
  // a bar's rows: "HP (Now)" and "HP (Max)"
  const resRows = useMemo(() => resNames.flatMap(n => (isBar(n) ? (["now", "max"] as const).map(p => ({ key: resKey(n, p), name: n, part: p as Part, shown: `${n} (${t(`effects.part.${p}`)})` }))
    : [{ key: resKey(n, ""), name: n, part: "" as Part, shown: n }])), [resNames, resources]);
  // every attack, and every damage roll, of any sheet; then the sheets' own rolls
  const general = [t("effects.attackRolls"), t("effects.damageRolls")];
  // the rolls, by the system's lists ("All Perícias", then each skill), then what no list has
  const byList = useMemo(() => rollSections(system.actions.lists, system.turns.list, rollables.filter(n => !general.includes(n)),
    [...effect.mods.filter(m => !m.at), ...known.map(rollable => ({ rollable }))].map(m => m.rollable).filter(n => !general.includes(n))), [system.actions.lists, system.turns.list, rollables, known, effect]);
  const refNames = useMemo(() => [...new Set([...resources.map(r => r.name), ...rollables])], [resources, rollables]);
  const q = search.trim().toLocaleLowerCase(), match = (n: string) => !q || n.toLocaleLowerCase().includes(q);
  const toggle = (r: string, yes: boolean) => setOn(s => { const n = new Set(s); if (yes) n.add(r); else n.delete(r); return n; });
  // only what it takes each turn from what the bearer has is damage
  const typed = (r: ResRow, part: Part) => { const v = resOf(r.value); return r.when === "turn" && part !== "max" && v !== null && !adds(v); };
  const setResRow = (name: string, row: ResRow | null) => { setRes(s => { const n = { ...s }; if (row) n[name] = row; else delete n[name]; return n; }); setWrong(null); };
  const valueOf = (v: string) => cleanEffectValue(v, EFFECT_RES.value);
  /** A resource's: with decimals (Speed -1.5) */
  const resOf = (v: string) => cleanEffectValue(v, EFFECT_RES.value, true);
  /** A roll's row: ticked, and by how much. `all`: a list's own row, every option of it (one ticked on its own wins); `missing`: no sheet has it. */
  const rollRow = (r: string, key: string, how: { all?: boolean; missing?: boolean } = {}) => {
    const shown = how.all ? t("effects.allOf", { name: r }) : r;
    return (
      <div key={key} className={how.all ? "effect-mod effect-mod-all" : "effect-mod"} role="listitem">
        <span className={how.missing ? "effect-mod-name effect-mod-missing" : "effect-mod-name"} title={how.all ? t("effects.allHint") : how.missing ? t("effects.notOnSheets") : r}>
          {shown}{how.missing && " ⚠"}
        </span>
        <input type="checkbox" aria-label={shown} checked={on.has(r)} onChange={e => { toggle(r, e.target.checked); setWrong(null); }} />
        <ValueInput names={refNames} label={t("effects.valueOf", { name: shown })} value={values[r] ?? ""} onChange={v => {
          setValues(s => ({ ...s, [r]: v }));
          toggle(r, v.trim() !== "" && v.trim() !== "0");
          setWrong(null);
        }} />
      </div>
    );
  };
  const submit = () => {
    if (!name.trim()) return setWrong(t("effects.nameIt"));
    const bad = [...[...on].filter(r => (values[r] ?? "").trim() && valueOf(values[r]!) === null), ...resRows.filter(r => res[r.key]?.value.trim() && resOf(res[r.key]!.value) === null).map(r => r.shown)];
    const badExtra = extras.find(x => { const v = x.value.trim() ? valueOf(x.value) : 0; return v === null || (!!v && !adds(v)); });
    if (badExtra) bad.push(t("effects.extraDamage"));
    bad.push(...otherRows.filter(x => x.how === "set" && x.rollable.trim() && (!x.value.trim() || valueOf(x.value) === null)).map(x => x.rollable));
    if (otherRows.some(x => { const v = x.how === "at.damage" && x.value.trim() ? valueOf(x.value) : 0; return v === null || (!!v && !adds(v)); })) bad.push(t("effects.extraDamage"));
    if (bad.length) return setWrong(t("effects.badValue", { name: bad[0]! }));
    const mods = [...[...on].flatMap(r => { const value = valueOf(values[r] ?? ""); return value === null ? [] : [{ rollable: r, value }]; }),
      ...extras.flatMap(x => { const value = valueOf(x.value); return value === null ? [] : [{ rollable: x.rollable, value, type: x.type }]; }),
      ...otherRows.flatMap((x): EffectMod[] => {
        const rollable = x.rollable.trim(), at = x.how.startsWith("at."), value = x.how === "set" || x.how === "at.damage" ? valueOf(x.value) : 0;
        const against = at ? { at: true as const, ...(x.mine ? { mine: true as const } : {}) } : {};
        if ((!rollable && !at) || value === null) return [];
        if (x.how === "at.damage") return value && (x.type || damageKinds[0]) ? [{ rollable, value, type: x.type || damageKinds[0]!, ...against }] : [];
        return [x.how === "set" ? { rollable, value, set: true } : { rollable, value: 0, luck: x.how.endsWith("better") ? "better" : "worse", ...against }];
      })];
    const lasts = until || duration.replace(/\s/g, "");
    if (!until && lasts && (!DURATION.test(lasts) || lasts === "0")) return setWrong(t("effects.badDuration"));
    const changes: EffectRes[] = resNames.flatMap((resource): EffectRes[] => {
      const rows = (isBar(resource) ? (["now", "max"] as const) : [""] as const).flatMap(part => {
        const r = res[resKey(resource, part)], value = r ? resOf(r.value) : null;
        return r && value !== null ? [{ resource, value, when: r.when, ...(part ? { part } : {}), ...(r.type && typed(r, part) ? { type: r.type } : {}) } as EffectRes] : [];
      });
      // the same on both, at the same time: one change (dice rolled once, a shield grows both)
      const [a, b] = rows;
      return a && b && a.value === b.value && a.when === b.when && !a.type ? [{ ...a, part: "both" as const }] : rows;
    });
    const shield = spent && changes.some(r => r.when === "while" && partOf(r) !== "now" && adds(r.value));
    const turned = cleanTurnChanges(parts.flatMap(part => { const r = rowOf(part); return r.how ? [{ part, value: Number(r.value || 0), set: r.how === "set" }] : []; }));
    const dice = rollDice.replace(/\s/g, "");
    if (dice && !TURN_DICE.test(dice)) return setWrong(t("effects.badRoll"));
    const brings = [...new Set(includes.split(",").map(x => x.trim().slice(0, LIMITS.effectName)).filter(x => x && !same(x, name.trim())))].slice(0, EFFECT_LIFE.includes);
    const called = cleanWords(tags, LIMITS.effectName, EFFECT_WORDS.tags), keepsOff = cleanWords(immune, LIMITS.effectName);
    const pct = (v: string) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
    const miss = { ...(pct(missBy) ? { by: pct(missBy) } : {}), ...(pct(missAt) ? { at: pct(missAt) } : {}) };
    const ends = rollEnds.trim() !== "" && Number.isFinite(Number(rollEnds)) ? Math.round(Number(rollEnds)) : undefined;
    const life = { ...(brings.length ? { includes: brings } : {}), ...(repeat.trim() && !same(repeat.trim(), name.trim()) ? { repeat: repeat.trim() } : {}),
      ...(dice ? { turnRoll: { dice, ...(ends !== undefined ? { ends } : {}) } } : {}), ...(miss.by || miss.at ? { miss } : {}) };
    const mark = cleanSymbol(symbol);
    const { duration: _d, symbol: _sy, res: _r, spent: _p, self: _f, start: _t, turn: _u, light: _l, vision: _v, size: _sz, group: _g,
      includes: _i, repeat: _e, turnRoll: _n, miss: _m, params: _q, count: _k, step: _st, keep: _kp, on: _on, tags: _tg, immune: _im, ...rest } = effect;
    const given = cleanParams(params.split(",").map(x => { const [n, d] = x.split(":"), v = d?.trim() ?? "";
      // a number, or words ("Elemento: fogo"; several: "fogo / frio")
      return { name: n ?? "", ...(!v ? {} : Number.isFinite(Number(v)) ? { default: Number(v) } : { text: v.split("/").map(w => w.trim()).filter(Boolean).join(", ") }) }; }));
    const light = lightLevel ? cleanEffectLight({ level: lightLevel, range: Number(lightRange), color: lightColor, strength: lightStrength }) : undefined, sees = cleanEffectVision(vision);
    if (lightLevel && !light) return setWrong(t("effects.badLight"));
    const sizeTo = cleanEffectSize(size);
    const counts = count && given.some(p => same(p.name, count)) ? count : "", by = Math.round(Number(step) || 1);
    // a saving throw's DC: a number or a formula; none is the DC of the action that put the effect on
    const noDc = trigs.find(x => x.save.trim() && x.dc.trim() && !cleanMath(x.dc));
    if (noDc) return setWrong(t("effects.on.badDc", { name: noDc.save.trim() }));
    const fires = trigs.map((x): EffectTrigger => ({ when: x.when, ...(counts && Math.round(Number(x.count)) ? { count: Math.round(Number(x.count)) } : {}),
      ...(x.put.trim() ? { put: x.put.trim() } : {}), ...(cleanWords(x.remove, LIMITS.effectName).length ? { remove: cleanWords(x.remove, LIMITS.effectName) } : {}), ...(x.end ? { end: true as const } : {}), ...(x.if ? { if: x.if } : {}),
      ...(x.save.trim() ? { save: { name: x.save.trim(), ...(cleanMath(x.dc) ? { dc: cleanMath(x.dc)! } : {}), ...(x.made ? { made: true as const } : {}) } } : {}) })).filter(x => x.count || x.put || x.remove || x.end);
    const counting = { ...(counts ? { count: counts, ...(by > 1 ? { step: by } : {}), ...(keep ? { keep: true } : {}) } : {}), ...(fires.length ? { on: fires } : {}) };
    onSave({ ...rest, name: name.trim(), mods, ...(mark ? { symbol: mark } : {}), ...(lasts ? { duration: lasts } : {}),
      ...(changes.length ? { res: changes } : {}), ...(shield ? { spent: true } : {}), ...(self.trim() ? { self: self.trim() } : {}),
      ...(start && changes.some(r => r.when === "turn") ? { start: true } : {}), ...(turned.length ? { turn: turned } : {}), ...(light ? { light } : {}), ...(sees ? { vision: sees } : {}), ...(sizeTo !== undefined ? { size: sizeTo } : {}),
      ...(group.trim() ? { group: group.trim() } : {}), ...(given.length ? { params: given } : {}), ...life, ...counting,
      ...(called.length ? { tags: called } : {}), ...(keepsOff.length ? { immune: keepsOff } : {}) }, rules);
  };

  return (
    <div className="system-form effect-form">
      <div className="effect-named">
        <input className="session-input-text" maxLength={LIMITS.effectName} placeholder={t("effects.name")} aria-label={t("effects.name")} value={name}
               autoFocus onChange={e => { setName(e.target.value); setWrong(null); }} />
        {/* cut to one character only when left: a kanji is typed as several letters first */}
        <input className="session-input-text" maxLength={SYMBOL_MAX} placeholder={t("effects.symbol")} aria-label={t("effects.symbol")} title={t("effects.symbolHint")}
               value={symbol} onChange={e => setSymbol(e.target.value)} onBlur={() => setSymbol(cleanSymbol(symbol))} />
      </div>
      <div className="effect-options">
        <select className="select-dropdown" aria-label={t("effects.lastsHow")} title={t("effects.lastsHow")} value={until}
                onChange={e => { setUntil(e.target.value); setWrong(null); }}>
          <option value="">{t("effects.untilTurns")}</option>
          <option value="fight">{t("effects.untilFight")}</option>
          <option value="scene">{t("effects.untilScene")}</option>
        </select>
        {!until && <input className="session-input-text" maxLength={12} placeholder={t("effects.duration")} aria-label={t("effects.duration")} title={t("effects.duration")}
               value={duration} onChange={e => { setDuration(e.target.value); setWrong(null); }} />}
        <datalist id="effect-others">{others.map(n => <option key={n} value={n} />)}</datalist>
        <input className="session-input-text" list="effect-groups" maxLength={LIMITS.effectName} placeholder={t("effects.group")} aria-label={t("effects.group")}
               title={t("effects.groupHint")} value={group} onChange={e => setGroup(e.target.value)} />
        <datalist id="effect-groups">{groups.split("\n").filter(Boolean).map(n => <option key={n} value={n} />)}</datalist>
      </div>
      <div className="effect-life">
        <input className="session-input-text" maxLength={(LIMITS.effectName + 2) * EFFECT_WORDS.tags} placeholder={t("effects.tags")} aria-label={t("effects.tags")}
               title={t("effects.tagsHint")} value={tags} onChange={e => setTags(e.target.value)} />
        <input className="session-input-text" list="effect-words" maxLength={(LIMITS.effectName + 2) * EFFECT_WORDS.words} placeholder={t("effects.immune")} aria-label={t("effects.immune")}
               title={t("effects.immuneHint")} value={immune} onChange={e => setImmune(e.target.value)} />
        <datalist id="effect-saves">{rollables.map(n => <option key={n} value={n} />)}</datalist>
        <datalist id="effect-words">{words.split("\n").filter(Boolean).map(n => <option key={n} value={n} />)}</datalist>
      </div>
      <div className="effect-light">
        <select className="select-dropdown" aria-label={t("effects.light")} title={t("effects.lightHint")} value={lightLevel}
                onChange={e => { setLightLevel(e.target.value as typeof lightLevel); setWrong(null); }}>
          <option value="">{t("effects.noLight")}</option>
          <option value="normal">💡 {t("gm.normalLight")}</option>
          <option value="twilight">💡 {t("gm.twilight")}</option>
          <option value="dark">🌑 {t("gm.darkness")}</option>
        </select>
        {lightLevel && <>
          <input className="session-input-text" type="number" min={1} max={1000} step="any" aria-label={t("effects.lightRange")} title={t("effects.lightRange")}
                 value={lightRange} onChange={e => { setLightRange(e.target.value); setWrong(null); }} />
          <span>{unit}</span>
          <input className="session-input-text" type="number" min={0} max={LIGHT_LIMITS.strength} placeholder={t("effects.lightStrength")} aria-label={t("effects.lightStrength")} title={t("effects.lightStrengthHint")}
                 value={lightStrength} onChange={e => setLightStrength(e.target.value)} />
        </>}
        {(lightLevel === "normal" || lightLevel === "twilight") && <>
          <label className="scene-light-check" title={t("scene.lightGlowHint")}>
            <input type="checkbox" checked={!!lightColor} onChange={e => setLightColor(e.target.checked ? WARM : "")} /> {t("scene.lightGlow")}
          </label>
          {lightColor && <input type="color" className="scene-light-color" aria-label={t("scene.lightColor")} title={t("scene.lightColor")} value={lightColor} onChange={e => setLightColor(e.target.value)} />}
        </>}
        <input className="session-input-text" list="effect-sizes" maxLength={LIMITS.effectName} placeholder={t("effects.size")} aria-label={t("effects.size")}
               title={t("effects.sizeHint")} value={size} onChange={e => setSize(e.target.value)} />
        <datalist id="effect-sizes">{["+1", "-1", ...(tokenSizes(system.actions) ?? []).map(s => s.name)].map(n => <option key={n} value={n} />)}</datalist>
      </div>
      <div className="effect-light" title={t("effects.visionHint")}>
        <span>👁 {t("effects.vision")}</span>
        {LIGHTS.map(l => (
          <label key={l}>{t(LIGHT_NAMES[l])} <input className="session-input-text" type="number" min={0} max={MOST_VISION} step="any" value={vision[l]}
                 onChange={e => setVision(v => ({ ...v, [l]: e.target.value }))} /></label>
        ))}
        <span>{unit}</span>
      </div>
      <div className="effect-life">
        <input className="session-input-text" maxLength={(LIMITS.effectName + 2) * EFFECT_LIFE.includes} placeholder={t("effects.includes")} aria-label={t("effects.includes")}
               title={t("effects.includesHint")} value={includes} onChange={e => setIncludes(e.target.value)} />
        <input className="session-input-text" list="effect-others" maxLength={LIMITS.effectName} placeholder={t("effects.repeat")} aria-label={t("effects.repeat")}
               title={t("effects.repeatHint")} value={repeat} onChange={e => setRepeat(e.target.value)} />
        <input className="session-input-text" maxLength={EFFECT_LIFE.dice} placeholder={t("effects.turnRoll")} aria-label={t("effects.turnRoll")} title={t("effects.turnRollHint")}
               value={rollDice} onChange={e => { setRollDice(e.target.value); setWrong(null); }} />
        <input className="session-input-text" type="number" min={-EFFECT_LIFE.ends} max={EFFECT_LIFE.ends} placeholder={t("effects.turnEnds")} aria-label={t("effects.turnEnds")}
               title={t("effects.turnEndsHint")} value={rollEnds} disabled={!rollDice.trim()} onChange={e => setRollEnds(e.target.value)} />
        <input className="session-input-text" maxLength={(EFFECT_PARAMS.name + 6) * EFFECT_PARAMS.count} placeholder={t("effects.params")} aria-label={t("effects.params")}
               title={t("effects.paramsHint")} value={params} onChange={e => setParams(e.target.value)} />
        <input className="session-input-text" type="number" min={0} max={100} placeholder={t("effects.missBy")} aria-label={t("effects.missBy")} title={t("effects.missByHint")}
               value={missBy} onChange={e => setMissBy(e.target.value)} />
        <input className="session-input-text" type="number" min={0} max={100} placeholder={t("effects.missAt")} aria-label={t("effects.missAt")} title={t("effects.missAtHint")}
               value={missAt} onChange={e => setMissAt(e.target.value)} />
      </div>
      <div className="effect-count-row" title={t("effects.countHint")}>
        <span className="effect-list-head">{t("effects.count")}</span>
        <select className="select-dropdown" aria-label={t("effects.count")} value={count} onChange={e => setCount(e.target.value)}>
          <option value="">{t("effects.countNone")}</option>
          {[...new Set([...paramNames, ...(count ? [count] : [])])].map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        {count && <>
          <input className="session-input-text" type="number" min={1} max={EFFECT_TRIGGERS.step} placeholder={t("effects.step")} aria-label={t("effects.step")} title={t("effects.stepHint")}
                 value={step} onChange={e => setStep(e.target.value)} />
          <label title={t("effects.keepHint")}><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> {t("effects.keep")}</label>
        </>}
      </div>
      <div className="effect-triggers" title={t("effects.onHint")}>
        <span className="effect-list-head">{t("effects.on")}</span>
        {trigs.map((x, i) => (
          <span key={i} className="effect-trigger">
            <select className="select-dropdown" aria-label={t("effects.on")} value={x.when} onChange={e => trig(i, { when: e.target.value as EffectWhen })}>
              {EFFECT_WHEN.map(w => <option key={w} value={w}>{t(w === "end" ? "effects.on.end_turn" : `effects.on.${w}`)}</option>)}
            </select>
            <input className="session-input-text" type="number" min={-EFFECT_TRIGGERS.step} max={EFFECT_TRIGGERS.step} placeholder={t("effects.on.count")} aria-label={t("effects.on.count")}
                   title={t("effects.on.count")} value={x.count} disabled={!count} onChange={e => trig(i, { count: e.target.value })} />
            <input className="session-input-text" list="effect-others" maxLength={LIMITS.effectName} placeholder={t("effects.on.put")} aria-label={t("effects.on.put")}
                   title={t("effects.on.putHint")} value={x.put} onChange={e => trig(i, { put: e.target.value })} />
            <input className="session-input-text" list="effect-words" maxLength={300} placeholder={t("effects.on.removes")} aria-label={t("effects.on.removes")}
                   title={t("effects.on.removesHint")} value={x.remove} onChange={e => trig(i, { remove: e.target.value })} />
            <label><input type="checkbox" checked={x.end} onChange={e => trig(i, { end: e.target.checked })} /> {t("effects.on.end")}</label>
            <select className="select-dropdown" aria-label={t("effects.on.if")} title={t("effects.on.ifHint")} value={x.if} onChange={e => trig(i, { if: e.target.value })}>
              <option value="">{t("effects.on.always")}</option>
              {[...new Set([...paramNames, ...(x.if ? [x.if] : [])])].map(p => <option key={p} value={p}>{t("effects.on.ifParam", { name: p })}</option>)}
            </select>
            <span className="effect-trigger-save" title={t("effects.on.saveHint")}>
              <input className="session-input-text" list="effect-saves" maxLength={LIMITS.effectName} placeholder={t("effects.on.save")} aria-label={t("effects.on.save")}
                     value={x.save} onChange={e => { trig(i, { save: e.target.value }); setWrong(null); }} />
              {x.save.trim() && <>
                <input className="session-input-text" maxLength={120} placeholder={t("effects.on.dc")} aria-label={t("effects.on.dc")} title={t("effects.on.dcHint")}
                       value={x.dc} onChange={e => { trig(i, { dc: e.target.value }); setWrong(null); }} />
                <select className="select-dropdown" aria-label={t("effects.on.who")} value={x.made ? "made" : "failed"} onChange={e => trig(i, { made: e.target.value === "made" })}>
                  <option value="failed">{t("effects.on.failed")}</option>
                  <option value="made">{t("effects.on.made")}</option>
                </select>
              </>}
            </span>
            <button type="button" className="grey-button" aria-label={t("effects.on.remove")} onClick={() => setTrigs(all => all.filter((_, j) => j !== i))}>×</button>
          </span>
        ))}
        {trigs.length < EFFECT_TRIGGERS.count && (
          <button type="button" className="grey-button" onClick={() => setTrigs(all => [...all, { when: "hit", count: "", put: "", remove: "", end: false, if: "", save: "", dc: "", made: false }])}>+ {t("effects.on.add")}</button>
        )}
      </div>
      {resources.length > 0 && (
        <select className="select-dropdown effect-when" aria-label={t("effects.turnStart")} value={start ? "start" : "end"} disabled={!eachTurn}
                onChange={e => setStart(e.target.value === "start")}>
          <option value="end">{t("effects.turnEnd")}</option>
          <option value="start">{t("effects.turnStart")}</option>
        </select>
      )}
      <div className="effect-options">
          <input className="session-input-text" list="effect-others" maxLength={LIMITS.effectName} placeholder={t("effects.self")} aria-label={t("effects.self")}
                 title={t("effects.selfHint")} value={self} onChange={e => setSelf(e.target.value)} />
      </div>
      <div className="effect-turn" title={t("effects.turnHint")}>
        <span className="effect-list-head">{t("effects.turn")}</span>
        {parts.map(p => {
          const r = rowOf(p), label = partName(plan, p);
          return (
            <span key={p} className="effect-turn-part">
              <span>{label}</span>
              <select className="select-dropdown" aria-label={label} value={r.how} onChange={e => turnRow(p, { how: e.target.value as TurnRow["how"], value: e.target.value === "set" ? "0" : e.target.value ? "1" : "" })}>
                <option value="">—</option>
                <option value="add">±</option>
                <option value="set">=</option>
              </select>
              {r.how && <input className="session-input-text" type="number" min={r.how === "set" ? -1 : -MAX_TURN_PARTS} max={MAX_TURN_PARTS} aria-label={t("effects.turnValue", { part: label })}
                               value={r.value} onChange={e => turnRow(p, { value: e.target.value })} />}
            </span>
          );
        })}
      </div>
      <div className="effect-rules target-rules" role="list" aria-label={t("effects.rules")}>
        <span className="effect-list-head">{t("effects.rules")}</span>
        {rules.map((r, i) => (
          <RuleCard key={i} rule={r} words={wordNames} onChange={x => setRules(all => all.map((y, j) => (j === i ? x : y)))} onRemove={() => setRules(all => all.filter((_, j) => j !== i))} />
        ))}
        <button type="button" className="grey-button" onClick={() => setRules(all => [...all, { name: name.trim(), kind: "resist", types: [], value: 50 }])}>+ {t("gm.rule")}</button>
      </div>
      <input type="search" className="session-input-text" placeholder={t("effects.search")} aria-label={t("effects.search")} value={search}
             onChange={e => setSearch(e.target.value)} />
      <div className="effect-list" role="list">
        {resRows.some(r => match(r.shown)) && <strong className="effect-list-head">{t("common.resources")}</strong>}
        {resRows.filter(r => match(r.shown)).map(({ key, part, shown }) => {
          const row = res[key], kinds = row?.type && !damageKinds.includes(row.type) ? [...damageKinds, row.type] : damageKinds;
          return (
            <div key={`res:${key}`} className="effect-mod effect-mod-res" role="listitem">
              <span className="effect-mod-name" title={shown}>{shown}</span>
              <input type="checkbox" aria-label={shown} checked={!!row} onChange={e => setResRow(key, e.target.checked ? { value: "", when: "while" } : null)} />
              <ValueInput names={refNames} label={t("effects.valueOf", { name: shown })} value={row?.value ?? ""}
                          onChange={v => setResRow(key, v ? { ...row, value: v, when: row?.when ?? "while" } : row ? { ...row, value: "" } : null)} />
              {part === "now" && row && <SidedRange value={row.value} />}
              {row && (
                <select className="select-dropdown" aria-label={t("effects.resWhen")} value={row.when} onChange={e => setResRow(key, { ...row, when: e.target.value as EffectResWhen })}>
                  <option value="while">{t("effects.whileOn")}</option>
                  <option value="turn">{t("effects.eachTurn")}</option>
                </select>
              )}
              {row && kinds.length > 0 && typed(row, part) && (
                <select className="select-dropdown" aria-label={t("chat.damageType")} title={t("effects.turnTypeHint")} value={row.type ?? ""} onChange={e => setResRow(key, { ...row, type: e.target.value || undefined })}>
                  <option value="">{t("effects.noType")}</option>
                  {kinds.map(k => <option key={k} value={k}>{k}</option>)}
                </select>
              )}
            </div>
          );
        })}
        {resRows.some(r => r.part === "max" && res[r.key]?.when === "while" && resOf(res[r.key]!.value) !== null && adds(resOf(res[r.key]!.value)!)) && (
          <label className="effect-spent" title={t("effects.spentHint")}>
            <input type="checkbox" checked={spent} onChange={e => setSpent(e.target.checked)} /> {t("effects.spent")}
          </label>
        )}
        {general.filter(match).map(r => rollRow(r, `g:${r}`))}
        {extras.map((x, i) => (
          <div key={`x:${i}`} className="effect-mod" role="listitem" title={x.rollable}>
            <select className="select-dropdown" aria-label={t("chat.damageType")} value={x.type} onChange={e => extra(i, { type: e.target.value })}>
              {damageKinds.map(k => <option key={k} value={k}>{k}</option>)}
            </select>
            <button type="button" className="grey-button" aria-label={t("chat.removeDamage")} title={t("chat.removeDamage")} onClick={() => setExtras(all => all.filter((_, j) => j !== i))}>×</button>
            <ValueInput names={refNames} label={t("effects.extraDamage")} value={x.value} onChange={value => extra(i, { value })} />
          </div>
        ))}
        {!q && damageKinds.length > 0 && (
          <button type="button" className="grey-button" title={t("effects.extraDamageHint")} onClick={() => setExtras(all => [...all, { rollable: general[1]!, value: "", type: damageKinds.find(k => !all.some(x => x.type === k)) ?? damageKinds[0]! }])}>+ {t("effects.extraDamage")}</button>
        )}
        {otherRows.map((x, i) => (
          <div key={`o:${i}`} className="effect-mod effect-mod-other" role="listitem">
            <input className="session-input-text" list={x.how.startsWith("at.") ? "effect-attack-tags" : "effect-saves"} aria-label={t(x.how.startsWith("at.") ? "effects.other.tag" : "effects.other.what")}
                   placeholder={t(x.how.startsWith("at.") ? "effects.other.everyAttack" : "effects.other.what")} value={x.rollable} maxLength={TABLE_EFFECTS.rollable} onChange={e => other(i, { rollable: e.target.value })} />
            <select className="select-dropdown" aria-label={t("effects.other.how")} value={x.how} onChange={e => other(i, { how: e.target.value as OtherHow })}>
              {OTHER_HOWS.filter(h => h !== "at.damage" || damageKinds.length > 0).map(h => <option key={h} value={h}>{t(`effects.other.${h}`)}</option>)}
            </select>
            <button type="button" className="grey-button" aria-label={t("common.remove")} title={t("common.remove")} onClick={() => setOtherRows(all => all.filter((_, j) => j !== i))}>×</button>
            {x.how === "at.damage" && <>
              <select className="select-dropdown" aria-label={t("chat.damageType")} value={x.type || damageKinds[0]} onChange={e => other(i, { type: e.target.value })}>
                {damageKinds.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ValueInput names={refNames} label={t("effects.extraDamage")} value={x.value} onChange={value => other(i, { value })} />
            </>}
            {x.how.startsWith("at.") && <label className="effect-spent" title={t("effects.other.mineHint")}>
              <input type="checkbox" checked={!!x.mine} onChange={e => other(i, { mine: e.target.checked })} /> {t("effects.other.mine")}</label>}
            {x.how === "set" && <ValueInput names={refNames} label={t("effects.other.set")} value={x.value} onChange={value => other(i, { value })} />}
          </div>
        ))}
        {otherRows.some(x => x.how.startsWith("at.")) && <datalist id="effect-attack-tags">{system.targets.tags.map(x => <option key={x} value={x} />)}</datalist>}
        {!q && <button type="button" className="grey-button" title={t("effects.other.hint")} onClick={() => setOtherRows(all => [...all, { rollable: "", how: "worse", value: "" }])}>+ {t("effects.other.add")}</button>}
        {!rollables.length && <p className="drawer-hint">{t("effects.noRollables")}</p>}
        {byList.sections.map(({ list, options }) => {
          const whole = q && match(list), opts = whole ? options : options.filter(o => match(o.name));
          if (!whole && !opts.length) return null;
          const changed = options.filter(o => on.has(o.name)).length;
          return (
            <div key={`l:${list}`} className="effect-list-group">
              <strong className="effect-list-head">{list}</strong>
              {rollRow(list, `all:${list}`, { all: true })}
              <details className="effect-list-options" open={!!q || changed > 0}>
                <summary>{t("effects.listOptions", { n: options.length })}{changed > 0 && ` · ${t("effects.listChanged", { n: changed })}`}</summary>
                {opts.map(o => rollRow(o.name, `${list}:${o.name}`, { missing: o.missing }))}
              </details>
            </div>
          );
        })}
        {byList.others.some(match) && (
          <details className="effect-list-options" open={!!q || byList.others.some(r => on.has(r)) || !byList.sections.length}>
            <summary className="effect-list-head">{byList.sections.length ? t("effects.otherRolls") : t("effects.sheetRolls")} ({byList.others.length})</summary>
            {byList.others.filter(match).map(r => rollRow(r, `o:${r}`))}
          </details>
        )}
      </div>
      <small className="drawer-hint">{t("effects.resHint")}</small>
      {wrong && <p className="drawer-hint effect-wrong" role="alert">{wrong}</p>}
      <InlineNotice notice={notice} />
      <div className="effect-actions">
        <button type="button" className="grey-button" disabled={busy} onClick={onCancel}>{t("common.cancel")}</button>
        <button type="button" className="gold-button" disabled={busy} onClick={submit}>{busy ? t("common.saving") : t("gm.save")}</button>
      </div>
    </div>
  );
}
