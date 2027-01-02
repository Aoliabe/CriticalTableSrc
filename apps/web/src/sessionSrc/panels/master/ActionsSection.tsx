// ActionsSection.tsx — System -> Actions: what actions (spells, powers, skills' uses) are in this game (the system file's
// `actions`): lists of words (activations, ranges…), and kinds, each with the fields its actions fill in and what using one
// costs, all written by the maker. Then a builder that makes one action of a kind, shows it as rule text and copies it as a
// sheet entry, and keeps it in the game's list (`actions.library`). The list comes first, folded on its own: actions
// imported from a file (a system file, a JSON sheet, copied entries: shared/sheet/actionLibrary.ts), found by name or kind,
// loaded into the builder, copied or taken out. On the table's System tab and in the workshop.
import { useEffect, useId, useState } from "react";
import {
  COLUMN_KINDS, OUTCOMES, OUTCOME_EFFECTS, outcomeLists, FIELD_ROLES, FIELD_TYPES, SPEND_MODES, DEFAULT_SPENDING, type SpendRule, GAME_LISTS, roleFits, sizeList, type ListColumn, KIND_STEPS, OPTION_ROLES, actionKind, actionList, cleanActionRules, renamedInMissing, cleanSystem, gameLists, withGame, type ActionCostRule, type ActionFieldDef, type ActionKind,
  type ActionList, type ActionOption, type ActionRules, type KindMods, type KindStep, type LibraryAction, type OptionTurn, ACTION_RULES, type TargetRules,
  USES_MAX, USES_PER, type UsesPer,
} from "@criticaltable/shared";
import {
  HIT_REACTIONS, MAX_OPTION_TIMES, RESIST_OUTCOMES, STEP_KINDS, type HitReaction, actionLookup, cleanAction, cleanPassive, entryOfAction, filledAction, optionNumber, optionText, workCosts, type Action, type Passive,
  type ActionOption as CastOption, type ActionStep, type ActionCost, costName, costResource,
} from "../../../shared/sheet/action";
import { changesText } from "../../../shared/sheet/changes";
import { FormulaError, calc, sumHasDice } from "../../../shared/sheet/formula";
import { SavedInput } from "../../../ui/SavedField";
import { toast } from "../../../shared/notice";
import { actionsInJson, mergeLibrary } from "../../../shared/sheet/actionLibrary";
import { libText } from "../../../shared/libCache";
import { DropZone } from "../../../ui/files/DropZone";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { InlineNotice } from "../../../ui/InlineNotice";
import type { Notice } from "../../../ui/useAction";
import { Section } from "../drawer/Section";
import { draftOf, grantsFrom, type GrantsDraft } from "../../../shared/sheet/grantsDraft";
import { GrantsEditor, SortInput } from "./GrantsEditor";
import { useSystem } from "./systemSource";
import { t } from "../../../i18n/i18n";

type Resist = NonNullable<Action["resist"]>;
const at = <T,>(all: T[], i: number, patch: Partial<T>) => all.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(all: T[], i: number) => all.filter((_, j) => j !== i);
const up = <T,>(all: T[], i: number) => { if (!i) return all; const out = [...all]; [out[i - 1], out[i]] = [out[i]!, out[i - 1]!]; return out; };
const newName = (base: string, had: { name: string }[]) => {
  let n = had.length + 1;
  while (had.some(x => x.name.toLowerCase() === `${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
};
const Remove = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="grey-button btn-compact" aria-label={t("common.remove")} onClick={onClick}>×</button>
);
const Add = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="grey-button btn-compact" onClick={onClick}>+ {label}</button>
);

/** System -> Lists: the lists of words the kinds' fields pick from (activations, ranges…), each option with its columns. */
export function ListsSection() {
  const { system, setSystem } = useSystem();
  const a = system.actions;
  return (
    <Section id="system-lists" title={t("gm.actions.lists")}>
      <div className="system-form actions-rules">
        <p className="drawer-hint">{t("gm.actions.lists.hint")}</p>
        <Lists lists={a.lists} turnList={system.turns.list} sizes={sizeList(a)?.name}
               set={(lists, turnList) => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, lists, sizes: listNow(a.sizes, a.lists, lists) }), targets: renamedIn(system.targets, a.lists, lists),
                                                              ...(turnList === undefined ? {} : { turns: { ...system.turns, list: turnList } }) }))} />
      </div>
    </Section>
  );
}

/** What a list is called now (a list is renamed in place: same count, same spot). */
function listNow(name: string | undefined, was: ActionList[], now: ActionList[]) {
  const i = name === undefined || was.length !== now.length ? -1 : was.findIndex(l => l.name === name);
  return i >= 0 ? now[i]!.name : name;
}
/** The damage names a list gives follow it when it's renamed. */
function renamedIn(tg: TargetRules, was: ActionList[], now: ActionList[]): TargetRules {
  const to = (name: string | undefined) => listNow(name, was, now);
  return { ...tg, typesList: to(tg.typesList), elementsList: to(tg.elementsList), tagsList: to(tg.tagsList) };
}

/** System -> Kinds: what sorts of actions the game has, each with its fields, costs and steps. */
export function KindsSection() {
  const { system, setSystem } = useSystem();
  const a = system.actions;
  return (
    <Section id="system-kinds" title={t("gm.actions.kinds")}>
      <div className="system-form actions-rules">
        <p className="drawer-hint">{t("gm.actions.hint")}</p>
        <div className="turns-modes" role="radiogroup" aria-label={t("gm.actions.spending")} title={t("gm.actions.spending.hint")}>
          <span>{t("gm.actions.spending")}</span>
          {SPEND_MODES.map(m => (
            <label key={m} className="gp-check" title={t(`gm.actions.spending.${m}.hint`)}>
              <input type="radio" name="spendMode" checked={(a.spending ?? DEFAULT_SPENDING) === m} onChange={() => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, spending: m }) }))} /> {t(`gm.turnMode.${m}`)}
            </label>
          ))}
        </div>
        <Kinds kinds={a.kinds} lists={a.lists} set={kinds => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, kinds }) }))} />
      </div>
    </Section>
  );
}

/** System -> Actions: the game's list of actions and the builder that makes them. */
export function ActionsSection() {
  const { system, setSystem, resources } = useSystem();
  const a = system.actions;
  return <ActionBuilder rules={withGame(a, gameLists(system.targets, resources, system.effects))} saves={system.targets.saveFrom} unit={system.measures.unit}
                        effects={system.effects.map(e => e.name)} resources={resources.map(r => r.name)}
                        keep={library => setSystem(cleanSystem({ ...system, actions: cleanActionRules({ ...a, library }) }))} />;
}

const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
/** "Padrão + Movimento", "Ação x2": what an option of the turn list takes, as typed. */
const takesText = (tk: OptionTurn["takes"]) => (tk ?? []).map(x => (x.n > 1 ? `${x.name} x${x.n}` : x.name)).join(" + ");
const readTakes = (v: string): OptionTurn["takes"] => {
  const out = v.split("+").map(x => x.trim()).filter(Boolean).map(x => { const m = /^(.*?)\s*[x×]\s*(\d)$/i.exec(x); return m ? { name: m[1]!, n: Number(m[2]) } : { name: x, n: 1 }; });
  return out.length ? out : undefined;
};
/** An option renamed in the turn list: the others' fallbacks and takes follow it. */
const renamed = (options: ActionOption[], j: number, name: string): ActionOption[] => {
  const was = options[j]!.name, to = (x: string) => (same(x, was) ? name : x);
  return options.map((o, k) => (k === j ? { ...o, name } : !o.turn ? o
    : { ...o, turn: { ...o.turn, ...(o.turn.or ? { or: to(o.turn.or) } : {}), ...(o.turn.takes ? { takes: o.turn.takes.map(x => ({ ...x, name: to(x.name) })) } : {}) } }));
};

/** Whether a formula is one, whatever its names come to. */
const reads = (formula: string) => { try { calc(formula, () => 1); return true; } catch { return false; } };

/** `turnList`: the list System -> Turn economy counts the turn by; renaming it renames that too (`set`'s second argument). */
/** A list's columns: each named, of a kind; renaming one moves its cells, removing one drops them. */
function Columns({ list, all, targets, set }: { list: ActionList; all: ActionList[]; targets: string; set: (patch: Partial<ActionList>) => void }) {
  const cols = list.columns ?? [];
  const put = (j: number, c: ListColumn) => set({
    columns: at(cols, j, c),
    ...(list.missing && c.name !== cols[j]!.name ? { missing: renamedInMissing(list.missing, cols[j]!.name, c.name) } : {}),
    options: list.options.map(o => {
      const was = cols[j]!.name, v = o.cells?.[was];
      if (v === undefined || (c.name === was && c.kind === cols[j]!.kind)) return o;
      const { [was]: _, ...rest } = o.cells!;
      return { ...o, cells: c.kind === cols[j]!.kind ? { ...rest, [c.name]: v } : rest };
    }),
  });
  const drop = (j: number) => set({ columns: without(cols, j), options: list.options.map(o => { if (!o.cells) return o; const { [cols[j]!.name]: _, ...rest } = o.cells; return { ...o, cells: rest }; }) });
  return (
    <div className="actions-row actions-sub actions-columns" title={t("gm.actions.columns.hint")}>
      <span className="actions-label">{t("gm.actions.columns")}</span>
      {cols.map((c, j) => (
        <span key={j} className="actions-column">
          <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={c.name} onSave={v => v.trim() && !v.includes(":") && put(j, { ...c, name: v.trim() })} />
          <select className="select-dropdown" aria-label={t("gm.actions.columnKind")} value={c.kind}
                  onChange={e => put(j, { name: c.name, kind: e.target.value as ListColumn["kind"] })}>
            {COLUMN_KINDS.map(k => <option key={k} value={k}>{t(`gm.actions.column.${k}`)}</option>)}
          </select>
          {c.kind === "list" && (
            <select className="select-dropdown" aria-label={t("gm.actions.column.of")} title={t("gm.actions.column.of")} value={c.list ?? ""}
                    onChange={e => put(j, { ...c, list: e.target.value || undefined })}>
              <option value="">—</option>
              {all.filter(x => !same(x.name, list.name)).map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
            </select>
          )}
          {c.kind === "mod" && (
            <SavedInput className="session-input-text" list={targets} aria-label={t("gm.actions.column.to")} title={t("gm.actions.column.to.hint")} placeholder={t("gm.actions.column.to")}
                        value={c.to ?? ""} onSave={v => put(j, { ...c, to: v.trim() || undefined })} />
          )}
          {c.kind === "mod" && (
            <SavedInput className="session-input-text" list={`${targets}-for`} aria-label={t("gm.actions.column.for")} title={t("gm.actions.column.for.hint")} placeholder={t("gm.actions.column.for")}
                        value={c.for ?? ""} onSave={v => put(j, { ...c, for: v.trim() || undefined })} />
          )}
          <Remove onClick={() => drop(j)} />
        </span>
      ))}
      {cols.length < ACTION_RULES.columns && <Add label={t("gm.actions.column")} onClick={() => set({ columns: [...cols, { name: newName(t("gm.actions.column"), cols), kind: "number" }] })} />}
    </div>
  );
}

/** An option's cell in one of its list's columns: picked from what the column takes, or typed. */
function Cell({ col, value, all, saves, onSave }: { col: ListColumn; value: string | number | undefined; all: ActionList[]; saves: string[]; onSave: (v: string | number | undefined) => void }) {
  const pick = (choices: [string, string][]) => {
    const v = String(value ?? "");
    return (
      <select className="select-dropdown" aria-label={col.name} title={col.name} value={v} onChange={e => onSave(e.target.value || undefined)}>
        <option value="">—</option>
        {!!v && !choices.some(c => c[0] === v) && <option value={v}>{v}</option>}
        {choices.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    );
  };
  const names = (l: ActionList | undefined): [string, string][] => (l?.options ?? []).map(o => [o.name, o.name]);
  if (col.kind === "outcome") return pick([...OUTCOMES.map(o => [o, t(`gm.actions.onSuccess.${o}`)] as [string, string]), ...outcomeLists({ lists: all }).flatMap(names)]);
  if (col.kind === "effects") return pick(OUTCOME_EFFECTS.map(o => [o, t(`gm.actions.effects.${o}`)]));
  if (col.kind === "save") return pick(saves.map(s => [s, s]));
  if (col.kind === "list") return pick(names(all.find(l => same(l.name, col.list ?? ""))));
  const n = col.kind === "number" || col.kind === "mod";
  return (
    <SavedInput className={n ? "session-input-text actions-num" : "session-input-text"} type={n ? "number" : "text"} step={col.kind === "mod" ? 1 : "any"}
                aria-label={col.name} title={col.kind === "mod" && col.to ? `${col.name}: ${col.to}` : col.name} placeholder={col.kind === "damage" ? "%Dano/2" : col.name} value={value === undefined ? "" : String(value)}
                onSave={v => onSave(v.trim() === "" ? undefined : n ? Number(v) : v.trim())} />
  );
}

function Lists({ lists, turnList, sizes, set }: { lists: ActionList[]; turnList: string; sizes?: string; set: (l: ActionList[], turnList?: string) => void }) {
  const source = useSystem(), { system, resources } = source, targets = useId();
  const all = [...lists, ...gameLists(system.targets, resources, system.effects)];
  // what a "Modifies" column may name: the rolls on the table's sheets, read once there is one, the resources and the lists
  const mods = lists.some(l => l.columns?.some(c => c.kind === "mod")), [rolls, setRolls] = useState<string[]>([]);
  useEffect(() => {
    if (mods) source.rollables(r => r.map(x => x.label)).then(names => setRolls(names), err => console.warn("The table's sheets:", err));
  }, [mods, source.rollables]);
  return (
    <fieldset className="actions-list actions-lists">
      <legend title={t("gm.actions.lists.hint")}>{t("gm.actions.lists")}</legend>
      {mods && <datalist id={targets}>{[...new Set([...resources.map(r => r.name), ...lists.map(l => l.name), ...rolls])].map(n => <option key={n} value={n} />)}</datalist>}
      {mods && <datalist id={`${targets}-for`}>{[...new Set([...system.targets.tags, ...lists.filter(l => l.pin).flatMap(l => [l.name, ...l.options.map(o => o.name)])])].map(n => <option key={n} value={n} />)}</datalist>}
      {lists.map((l, i) => {
        const turns = !!turnList && same(l.name, turnList);
        const putTurn = (j: number, patch: Partial<OptionTurn>) => {
          const turn = { ...l.options[j]!.turn, ...patch };
          set(at(lists, i, { options: at(l.options, j, { turn: Object.values(turn).some(v => v !== undefined) ? turn : undefined }) }));
        };
        return (
        <div key={i} className="actions-kind">
          <div className="actions-row">
            <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={l.name}
                        onSave={v => set(at(lists, i, { name: v }), turns ? v : undefined)} />
            <label className="gp-check actions-pin" title={t("gm.actions.pin.hint")}>
              <input type="checkbox" checked={!!l.pin} onChange={e => set(at(lists, i, { pin: e.target.checked || undefined }))} /> {t("gm.actions.pin")}
            </label>
            <Remove onClick={() => set(without(lists, i))} />
          </div>
          {turns && <span className="actions-label">{t("gm.actions.turnList")}</span>}
          <Columns list={l} all={all} targets={targets} set={patch => set(at(lists, i, patch))} />
          {(!!l.missing || !!l.columns?.length && !turns && !same(l.name, sizes ?? "")) && (
            <div className="actions-row actions-sub" title={t("gm.actions.missing.hint")}>
              <span className="actions-label">{t("gm.actions.missing")}</span>
              <SavedInput className="session-input-text" aria-label={t("gm.actions.missing")} placeholder={`floor(%${t("gm.actions.missing.level")}/2)+%${/\s/.test(l.columns?.[0]?.name ?? "") ? `{${l.columns![0]!.name}}` : l.columns?.[0]?.name ?? ""}`}
                          maxLength={ACTION_RULES.formula} value={l.missing ?? ""} onSave={v => set(at(lists, i, { missing: v.trim() || undefined }))} />
              {!!l.missing && !reads(l.missing) && <small className="je-calc wrong">{t("gm.actions.missing.wrong")}</small>}
            </div>
          )}
          {l.options.map((o, j) => (
            <div key={j} className={turns ? "actions-turn-option" : undefined}>
            <div className={l.columns?.length ? "actions-row actions-sub actions-cells" : "actions-row actions-sub"}>
              <SavedInput className="session-input-text" aria-label={t("gm.actions.option")} value={o.name}
                          onSave={v => set(at(lists, i, { options: turns ? renamed(l.options, j, v) : at(l.options, j, { name: v }) }))} />
              <SavedInput className="session-input-text actions-num" type="number" step="any" aria-label={t("gm.actions.number")}
                          title={t(turns ? "gm.turnListParts" : same(l.name, sizes ?? "") ? "gm.sizeList.cells" : "gm.actions.number.hint")} placeholder={turns ? "∞" : undefined}
                          value={o.value === undefined ? "" : String(o.value)}
                          onSave={v => set(at(lists, i, { options: at(l.options, j, { value: v === "" ? undefined : Number(v) }) }))} />
              {(l.columns ?? []).map(c => (
                <Cell key={c.name} col={c} value={o.cells?.[c.name]} all={all} saves={system.targets.saveFrom}
                      onSave={v => { const { [c.name]: _, ...rest } = o.cells ?? {}; set(at(lists, i, { options: at(l.options, j, { cells: v === undefined ? rest : { ...rest, [c.name]: v } }) })); }} />
              ))}
              <Remove onClick={() => set(at(lists, i, { options: without(l.options, j) }))} />
            </div>
            {turns && (
              <div className="actions-row actions-sub actions-turn-row">
                <select className="select-dropdown" aria-label={t("gm.turnRole")} title={t("gm.turnRole.hint")} value={o.turn?.role ?? ""}
                        onChange={e => putTurn(j, { role: (e.target.value || undefined) as OptionTurn["role"] })}>
                  <option value="">{t("gm.turnRole.none")}</option>
                  {OPTION_ROLES.map(r => <option key={r} value={r}>{t(`gm.turnRole.${r}`)}</option>)}
                </select>
                <label className="actions-turn-or" title={t("gm.turnOr.hint")}>{t("gm.turnOr")}
                  <select className="select-dropdown" aria-label={t("gm.turnOr")} value={o.turn?.or ?? ""} onChange={e => putTurn(j, { or: e.target.value || undefined })}>
                    <option value="">—</option>
                    {l.options.filter((_, k) => k !== j).map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
                  </select>
                </label>
                <SavedInput className="session-input-text" aria-label={t("gm.turnTakes")} title={t("gm.turnTakes.hint")} placeholder={t("gm.turnTakes")}
                            value={takesText(o.turn?.takes)} onSave={v => putTurn(j, { takes: readTakes(v) })} />
              </div>
            )}
            </div>
          ))}
          <div className="actions-sub"><Add label={t("gm.actions.option")} onClick={() => set(at(lists, i, { options: [...l.options, { name: newName(t("gm.actions.option"), l.options) }] }))} /></div>
        </div>
        );
      })}
      <Add label={t("gm.actions.list")} onClick={() => set([...lists, { name: newName(t("gm.actions.list"), lists), options: [] }])} />
    </fieldset>
  );
}

function Kinds({ kinds, lists, set }: { kinds: ActionKind[]; lists: ActionList[]; set: (k: ActionKind[]) => void }) {
  const { resources } = useSystem();
  return (
    <fieldset className="actions-list actions-kinds">
      <legend>{t("gm.actions.kinds")}</legend>
      {kinds.map((k, i) => {
        const putField = (j: number, f: Partial<ActionFieldDef>) => set(at(kinds, i, { fields: at(k.fields, j, f) }));
        const putCost = (j: number, c: Partial<ActionCostRule>) => set(at(kinds, i, { costs: at(k.costs, j, c) }));
        const spends = k.spends ?? [], putSpend = (j: number, x: Partial<SpendRule>) => set(at(kinds, i, { spends: at(spends, j, x) }));
        const steps = k.steps ?? [], putStep = (j: number, x: Partial<KindStep>) => set(at(kinds, i, { steps: at(steps, j, x) }));
        const mods = k.mods ?? [], putMod = (j: number, m: Partial<KindMods>) => set(at(kinds, i, { mods: at(mods, j, m) }));
        return (
          <div key={i} className="actions-kind">
            <div className="actions-row">
              <SavedInput className="session-input-text actions-kind-name" aria-label={t("gm.actions.name")} value={k.name} onSave={v => set(at(kinds, i, { name: v }))} />
              <label className="gp-check" title={t("gm.actions.kindCheck.hint")}><input type="checkbox" checked={!!k.check} onChange={e => set(at(kinds, i, { check: e.target.checked || undefined }))} /> {t("gm.actions.kindCheck")}</label>
              <Remove onClick={() => set(without(kinds, i))} />
            </div>
            <span className="actions-label">{t("gm.actions.fields")}</span>
            {k.fields.map((f, j) => (
              <div key={j} className="actions-row actions-sub">
                <span className="actions-cells">
                <SavedInput className="session-input-text" aria-label={t("gm.actions.name")} value={f.name} onSave={v => putField(j, { name: v })} />
                <select className="select-dropdown" aria-label={t("gm.actions.type")} value={f.type}
                        onChange={e => { const type = e.target.value as ActionFieldDef["type"]; putField(j, { type, list: type === "choice" ? f.list ?? lists[0]?.name ?? GAME_LISTS[0] : undefined, of: type === "row" ? f.of ?? { kind: k.name } : undefined }); }}>
                  {FIELD_TYPES.map(x => <option key={x} value={x}>{t(`gm.actions.type.${x}`)}</option>)}
                </select>
                {f.type === "choice" && (
                  <select className="select-dropdown" aria-label={t("gm.actions.list")} title={t("gm.actions.gameLists.hint")} value={f.list} onChange={e => putField(j, { list: e.target.value })}>
                    {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
                    <optgroup label={t("gm.actions.gameLists")}>
                      {GAME_LISTS.map(g => <option key={g} value={g}>{t(`gm.actions.game.${g.slice(1)}`)}</option>)}
                    </optgroup>
                  </select>
                )}
                {f.type === "row" && <>
                  <select className="select-dropdown" aria-label={t("gm.actions.rowOf")} title={t("gm.actions.rowOf")} value={f.of?.kind ?? ""} onChange={e => putField(j, { of: { ...f.of, kind: e.target.value } })}>
                    {!kinds.some(x => x.name === f.of?.kind) && <option value={f.of?.kind ?? ""}>{f.of?.kind ?? ""}</option>}
                    {kinds.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
                  </select>
                  <SavedInput className="session-input-text" aria-label={t("gm.actions.mods.field")} placeholder={t("gm.actions.mods.field")} value={f.of?.field ?? ""}
                              onSave={v => putField(j, { of: { kind: k.name, ...f.of, field: v || undefined } })} />
                  <SavedInput className="session-input-text" aria-label={t("gm.actions.mods.is")} placeholder={t("gm.actions.rowIs")} value={f.of?.is ?? ""}
                              onSave={v => putField(j, { of: { kind: k.name, ...f.of, is: v || undefined } })} />
                </>}
                {f.type === "formula" && lists.length > 0 && (
                  <select className="select-dropdown" aria-label={t("gm.actions.dieSteps")} title={t("gm.actions.dieSteps.hint")} value={f.list ?? ""} onChange={e => putField(j, { list: e.target.value || undefined })}>
                    <option value="">{t("gm.actions.dieSteps.none")}</option>
                    {lists.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}
                  </select>
                )}
                <SavedInput className="session-input-text" aria-label={t("gm.actions.default")} placeholder={t(f.type === "formula" ? "gm.actions.formula" : "gm.actions.default")}
                            value={f.default ?? ""} onSave={v => putField(j, { default: v || undefined })} />
                <select className="select-dropdown" aria-label={t("gm.actions.role")} title={t("gm.actions.role.hint")} value={f.role ?? ""}
                        onChange={e => putField(j, { role: (e.target.value || undefined) as ActionFieldDef["role"] })}>
                  <option value="">{t("gm.actions.role.none")}</option>
                  {FIELD_ROLES.filter(r => roleFits(r, f.type) || f.role === r).map(r => {
                    const taken = f.role !== r && k.fields.some(x => x.role === r);   // a kind has one field per role
                    return <option key={r} value={r} disabled={taken}>{t(`gm.actions.role.${r}`)}{taken ? ` (${t("gm.actions.role.taken")})` : ""}</option>;
                  })}
                </select>
                </span>
                <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!j} onClick={() => set(at(kinds, i, { fields: up(k.fields, j) }))}>↑</button>
                <Remove onClick={() => set(at(kinds, i, { fields: without(k.fields, j) }))} />
              </div>
            ))}
            <div className="actions-sub">
              <Add label={t("gm.actions.field")} onClick={() => set(at(kinds, i, { fields: [...k.fields, { name: newName(t("gm.actions.field"), k.fields), type: "text" }] }))} />
            </div>
            <span className="actions-label" title={t("gm.actions.costs.hint")}>{t("gm.actions.costs")}</span>
            {k.costs.map((c, j) => (
              <div key={j} className="actions-row actions-sub">
                <span className="actions-cells">
                <select className="select-dropdown" aria-label={t("gm.actions.resource")} value={c.resource} onChange={e => putCost(j, { resource: e.target.value })}>
                  {!resources.some(r => r.name === c.resource) && !k.fields.some(f => `%{${f.name}}` === c.resource) && <option value={c.resource}>{c.resource}</option>}
                  {resources.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
                  {k.fields.some(f => f.type === "choice" || f.type === "text") && (
                    <optgroup label={t("gm.actions.resourceField")}>
                      {k.fields.filter(f => f.type === "choice" || f.type === "text").map(f => <option key={f.name} value={`%{${f.name}}`}>{f.name}</option>)}
                    </optgroup>
                  )}
                </select>
                <SavedInput className="session-input-text" aria-label={t("gm.actions.formula")} placeholder="pick(%Círculo, 1, 3, 6, 10, 15)" value={c.formula}
                            onSave={v => putCost(j, { formula: v })} />
                <SavedInput className="session-input-text" aria-label={t("gm.actions.most")} title={t("gm.actions.most")} placeholder={t("gm.actions.most")}
                            value={c.most ?? ""} onSave={v => putCost(j, { most: v || undefined })} />
                </span>
                <Remove onClick={() => set(at(kinds, i, { costs: without(k.costs, j) }))} />
              </div>
            ))}
            <div className="actions-sub">
              <Add label={t("gm.actions.cost")} onClick={() => set(at(kinds, i, { costs: [...k.costs, { resource: resources[0]?.name ?? "PM", formula: "1" }] }))} />
            </div>
            <span className="actions-label" title={t("gm.actions.spends.hint")}>{t("gm.actions.spends")}</span>
            {spends.map((x, j) => (
              <div key={j} className="actions-row actions-sub">
                <span className="actions-cells">
                <SavedInput className="session-input-text" aria-label={t("gm.actions.spends.n")} title={t("gm.actions.spends.n.hint")} placeholder="1" value={x.formula} onSave={v => putSpend(j, { formula: v })} />
                <SavedInput className="session-input-text" aria-label={t("gm.actions.spends.column")} title={t("gm.actions.spends.column.hint")} placeholder={t("gm.actions.spends.column")} value={x.column}
                            onSave={v => putSpend(j, { column: v })} />
                <select className="select-dropdown" aria-label={t("gm.actions.spends.row")} title={t("gm.actions.spends.row.hint")} value={x.row ?? ""} onChange={e => putSpend(j, { row: e.target.value || undefined })}>
                  <option value="">{t("gm.actions.spends.itself")}</option>
                  {x.row && !k.fields.some(f => f.type === "row" && f.name === x.row) && <option value={x.row}>{x.row}</option>}
                  {k.fields.filter(f => f.type === "row").map(f => <option key={f.name} value={f.name}>{t("gm.actions.spends.of", { field: f.name })}</option>)}
                </select>
                <SavedInput className="session-input-text" aria-label={t("gm.actions.spends.leaves")} title={t("gm.actions.spends.leaves.hint")} placeholder={t("gm.actions.spends.leaves")} value={x.leaves ?? ""}
                            onSave={v => putSpend(j, { leaves: v || undefined })} />
                </span>
                <Remove onClick={() => set(at(kinds, i, { spends: without(spends, j) }))} />
              </div>
            ))}
            {spends.length < ACTION_RULES.costs && (
              <div className="actions-sub">
                <Add label={t("gm.actions.spends.add")} onClick={() => set(at(kinds, i, { spends: [...spends, { column: t("gm.actions.spends.quantity"), formula: "1" }] }))} />
              </div>
            )}
            <span className="actions-label" title={t("gm.actions.kindSteps.hint")}>{t("gm.actions.steps")}</span>
            {steps.map((x, j) => (
              <div key={j} className="actions-row actions-sub">
                <span className="actions-cells">
                <select className="select-dropdown" aria-label={t("gm.actions.step")} value={x.do} onChange={e => putStep(j, { do: e.target.value as KindStep["do"] })}>
                  {KIND_STEPS.map(d => <option key={d} value={d}>{t(`gm.actions.do.${d}`)}</option>)}
                </select>
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.hit")} placeholder={`${t("gm.actions.hit")}: %Bônus`} value={x.hit ?? ""}
                                               onSave={v => putStep(j, { hit: v || undefined })} />}
                {(x.do === "atk" || x.do === "heal") && <SavedInput className="session-input-text" aria-label={t("gm.actions.dice")} placeholder="%Dano" value={x.dice ?? ""}
                                                                    onSave={v => putStep(j, { dice: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.extra")} title={t("gm.actions.extra.hint")}
                                               placeholder={`${t("gm.actions.extra")}: %{Dano Extra}`} value={x.extra ?? ""}
                                               onSave={v => putStep(j, { extra: v || undefined })} />}
                {x.do === "atk" && x.extra && <SavedInput className="session-input-text" aria-label={t("gm.actions.extraType")} title={t("gm.actions.extraType.hint")}
                                               placeholder={t("gm.actions.extraType")} value={x.extraType ?? ""}
                                               onSave={v => putStep(j, { extraType: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.vs")} title={t("gm.actions.vs.hint")}
                                               placeholder={`${t("gm.actions.vs")}: %{Contra}`} value={x.vs ?? ""}
                                               onSave={v => putStep(j, { vs: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.onHit")} title={t("gm.actions.onHit.hint")}
                                               placeholder={`${t("gm.actions.onHit")}: %{Efeito}`} value={x.effect ?? ""}
                                               onSave={v => putStep(j, { effect: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.onCrit")} title={t("gm.actions.onCrit.hint")}
                                               placeholder={`${t("gm.actions.onCrit")}: %{Efeito}`} value={x.critEffect ?? ""}
                                               onSave={v => putStep(j, { critEffect: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.critType")} title={t("gm.actions.critType.hint")}
                                               placeholder={t("gm.actions.critType")} value={x.critType ?? ""}
                                               onSave={v => putStep(j, { critType: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.critDamage")} title={t("gm.actions.critDamage.hint")}
                                               placeholder={`${t("gm.actions.critDamage")}: +1d10`} value={x.critDamage ?? ""}
                                               onSave={v => putStep(j, { critDamage: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.tags")} title={t("gm.actions.tags.hint")}
                                               placeholder={`${t("gm.actions.tags")}: %{Material}`} value={x.tags ?? ""}
                                               onSave={v => putStep(j, { tags: v || undefined })} />}
                {x.do === "atk" && <SavedInput className="session-input-text" aria-label={t("gm.actions.pierce")} title={t("gm.actions.pierce.hint")}
                                               placeholder={`${t("gm.actions.pierce")}: 5`} value={x.pierce ?? ""}
                                               onSave={v => putStep(j, { pierce: v || undefined })} />}
                {(x.do === "atk" || x.do === "heal") && <SavedInput className="session-input-text" aria-label={t("gm.actions.lands")} title={t("gm.actions.lands.hint")}
                                               placeholder={`${t("gm.actions.lands")}: HP`} value={x.resource ?? ""}
                                               onSave={v => putStep(j, { resource: v || undefined })} />}
                {(x.do === "atk" || x.do === "heal" || x.do === "effect") && <SavedInput className="session-input-text" aria-label={t("gm.actions.removes")} title={t("gm.actions.removes.hint")}
                                               placeholder={`${t("gm.actions.removes")}: %{Remove}`} value={x.remove ?? ""}
                                               onSave={v => putStep(j, { remove: v || undefined })} />}
                {x.do !== "say" && x.do !== "save" && <label className="gp-check" title={t("gm.actions.noSave.hint")}><input type="checkbox" checked={x.save === false} onChange={e => putStep(j, { save: e.target.checked ? false : undefined })} /> {t("gm.actions.noSave")}</label>}
                <SavedInput className="session-input-text" aria-label={t("gm.actions.label")} placeholder={t("gm.actions.label")} value={x.label ?? ""}
                            onSave={v => putStep(j, { label: v || undefined })} />
                </span>
                <Remove onClick={() => set(at(kinds, i, { steps: without(steps, j) }))} />
              </div>
            ))}
            {steps.length < ACTION_RULES.steps && (
              <div className="actions-sub">
                <Add label={t("gm.actions.step")} onClick={() => set(at(kinds, i, { steps: [...steps, { do: "atk" }] }))} />
              </div>
            )}
            <span className="actions-label" title={t("gm.actions.mods.hint")}>{t("gm.actions.mods")}</span>
            {mods.map((m, j) => (
              <div key={j} className="actions-row actions-sub">
                <span className="actions-cells">
                <select className="select-dropdown" aria-label={t("gm.actions.kind")} value={m.kind} onChange={e => putMod(j, { kind: e.target.value })}>
                  {!kinds.some(x => x.name === m.kind) && <option value={m.kind}>{m.kind}</option>}
                  {kinds.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
                </select>
                <SavedInput className="session-input-text" aria-label={t("gm.actions.mods.field")} placeholder={t("gm.actions.mods.field")} value={m.field ?? ""}
                            onSave={v => putMod(j, { field: v || undefined })} />
                <SavedInput className="session-input-text" aria-label={t("gm.actions.mods.is")} placeholder={t("gm.actions.mods.is")} value={m.is ?? ""}
                            onSave={v => putMod(j, { is: v || undefined })} />
                </span>
                <Remove onClick={() => set(at(kinds, i, { mods: without(mods, j) }))} />
              </div>
            ))}
            {mods.length < ACTION_RULES.mods && (
              <div className="actions-sub">
                <Add label={t("gm.actions.mod")} onClick={() => set(at(kinds, i, { mods: [...mods, { kind: kinds.find(x => x !== k)?.name ?? k.name }] }))} />
              </div>
            )}
          </div>
        );
      })}
      <Add label={t("gm.actions.kind")} onClick={() => set([...kinds, { name: newName(t("gm.actions.kind"), kinds), fields: [], costs: [] }])} />
    </fieldset>
  );
}

/** The action being built, kept in this browser. */
/** `gives`: what having it changes on the sheet, a line each; `passive`: the rest of what it gives, kept as it came. */
type Built = { label: string; text: string; action: Action; gives?: string; passive?: Passive; sort?: string; grants?: GrantsDraft };
const passiveOf = (b: Built): Passive | undefined => cleanPassive({ ...b.passive, changes: b.gives });
const builtOf = (x: LibraryAction): Built => { const p = cleanPassive(x.passive); return { label: x.label, text: x.text ?? "", action: cleanAction(x.action) ?? { steps: [] }, ...(p ? { passive: p, gives: changesText(p.changes) } : {}), ...(x.sort ? { sort: x.sort } : {}), ...(x.grants ? { grants: draftOf(x.grants) } : {}) }; };
const BUILT = "ct-action-builder";
const emptyBuilt = (): Built => ({ label: "", text: "", action: { steps: [{ do: "atk" }] } });
function keptBuilt(): Built {
  try {
    const b = JSON.parse(localStorage.getItem(BUILT) ?? "") as Built, action = cleanAction(b?.action);
    if (action) return { label: String(b.label ?? ""), text: String(b.text ?? ""), action, ...(b.passive ? { passive: b.passive } : {}), ...(typeof b.gives === "string" ? { gives: b.gives } : {}), ...(typeof b.sort === "string" ? { sort: b.sort } : {}), ...(Array.isArray(b.grants?.steps) ? { grants: b.grants } : {}) };
  } catch { /* a new one */ }
  return emptyBuilt();
}

function ActionBuilder({ rules, saves, unit, effects, resources, keep }: { rules: ActionRules; saves: string[]; unit: string; effects: string[]; resources: string[]; keep: (l: LibraryAction[]) => void }) {
  const [b, setB] = useState<Built>(keptBuilt), { holds, targets } = useSystem().system, degrees = targets.degrees.map(d => d.name);
  const library = rules.library, same = (x: LibraryAction) => x.label.toLowerCase() === b.label.trim().toLowerCase();
  const kept = library.some(same);
  const save = () => {
    const label = b.label.trim();
    if (!label) return toast(t("gm.actions.nameIt"), "err");
    const grants = grantsFrom(b.grants), sort = b.sort?.trim();
    const item: LibraryAction = { label, ...(b.text.trim() ? { text: b.text.trim() } : {}), ...(sort ? { sort } : {}), action: b.action as unknown as Record<string, unknown>, ...(passiveOf(b) ? { passive: passiveOf(b)! } : {}), ...(grants ? { grants } : {}) };
    if (JSON.stringify(item.action).length > ACTION_RULES.action) return toast(t("gm.actions.tooBig"), "err");
    if (!kept && library.length >= ACTION_RULES.library) return toast(t("gm.actions.listFull", { n: ACTION_RULES.library }), "err");
    keep(kept ? library.map(x => (same(x) ? item : x)) : [...library, item]);
    toast(t(kept ? "gm.actions.updated" : "gm.actions.saved"), "ok");
  };
  useEffect(() => { try { localStorage.setItem(BUILT, JSON.stringify(b)); } catch { /* it stays until the page closes */ } }, [b]);
  const a = b.action, kind = actionKind(rules, a.kind);
  const put = (patch: Partial<Action>) => setB(x => ({ ...x, action: { ...x.action, ...patch } }));
  const putField = (name: string, v: string) => {
    const fields = { ...a.fields };
    if (v === "") delete fields[name]; else fields[name] = v;
    put({ fields });
  };
  const putStep = (i: number, s: Partial<ActionStep>) => put({ steps: at(a.steps, i, s) });
  const pick = (value: string | undefined, options: string[], onPick: (v: string | undefined) => void, label: string) => (
    <select className="select-dropdown" aria-label={label} value={value ?? ""} onChange={e => onPick(e.target.value || undefined)}>
      <option value="">—</option>
      {!!value && !options.includes(value) && <option value={value}>{value}</option>}
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const copy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(entryOfAction(b.label, a, rules, b.text, passiveOf(b)), null, 2));
    toast(t("gm.actions.copied"), "ok");
  };
  return (
    <Section id="system-action-builder" title={t("gm.actions.builder")}>
      <div className="system-form action-builder">
        <Library rules={rules} editing={b.label} keep={keep}
                 load={x => setB(builtOf(x))} />
        <label>{t("gm.actions.name")}
          <input className="session-input-text" value={b.label} maxLength={80} onChange={e => setB(x => ({ ...x, label: e.target.value }))} />
        </label>
        <label title={t("gm.grants.sort.hint")}>{t("gm.grants.sort")}
          <SortInput library={library} value={b.sort ?? ""} onChange={sort => setB(x => ({ ...x, sort }))} />
        </label>
        <label className="system-row">{t("gm.actions.kind")}
          {pick(a.kind, rules.kinds.map(k => k.name), v => put({ kind: v }), t("gm.actions.kind"))}
        </label>
        {!rules.kinds.length && <p className="drawer-hint">{t("gm.actions.noKinds")}</p>}
        {kind?.fields.map(f => {
          const v = a.fields?.[f.name];
          const value = v === undefined ? "" : String(v);
          if (f.type === "choice") return (
            <label key={f.name} className="system-row">{f.name}
              {pick(value || f.default, actionList(rules, f.list)?.options.map(o => o.name) ?? [], x => putField(f.name, x ?? ""), f.name)}
            </label>
          );
          return (
            <label key={f.name} className={f.type === "number" ? "system-row" : undefined}>{f.name}
              <input className={f.type === "number" ? "session-input-text actions-num" : "session-input-text"} type={f.type === "number" ? "number" : "text"}
                     value={value} placeholder={f.default ?? ""} aria-label={f.name} onChange={e => putField(f.name, e.target.value)} />
            </label>
          );
        })}
        <div className="actions-row">
          <span>{t("gm.actions.resist")}</span>
          {pick(a.resist?.save, saves, v => put(v ? { resist: { ...a.resist, save: v } } : { resist: undefined, resisted: undefined }), t("gm.actions.resist"))}
          {a.resist && (
            <select className="select-dropdown" aria-label={t("gm.actions.onSuccess")} value={a.resist.onSuccess ?? (a.resist.outcome ? `o:${a.resist.outcome}` : "")}
                    onChange={e => { const v = e.target.value, { onSuccess: _o, outcome: _x, ...r } = a.resist!;
                      put({ resist: { ...r, ...(v.startsWith("o:") ? { outcome: v.slice(2) } : v ? { onSuccess: v as Resist["onSuccess"] } : {}) } }); }}>
              <option value="">—</option>
              {RESIST_OUTCOMES.map(o => <option key={o} value={o}>{t(`gm.actions.onSuccess.${o}`)}</option>)}
              {[...new Set([...(a.resist.outcome ? [a.resist.outcome] : []), ...outcomeLists(rules).flatMap(l => l.options.map(o => o.name))])]
                .map(o => <option key={o} value={`o:${o}`}>{o}</option>)}
            </select>
          )}
        </div>
        {(a.resist || a.resisted) && (
          <div className="actions-row" title={t("gm.actions.resisted.hint")}>
            <span>{t("gm.actions.resisted")}</span>
            {pick(a.resisted, effects, v => put({ resisted: v }), t("gm.actions.resisted"))}
          </div>
        )}
        {a.resist && [...new Set([...degrees, ...(a.degrees ?? []).map(d => d.degree)])].map(name => (
          <div key={name} className="actions-row" title={t("gm.actions.degree.hint")}>
            <span>{name}</span>
            {pick(a.degrees?.find(d => d.degree === name)?.effect, effects, v => {
              const left = (a.degrees ?? []).filter(d => d.degree !== name), all = v ? [...left, { degree: name, effect: v }] : left;
              put({ degrees: all.length ? all : undefined });
            }, name)}
          </div>
        ))}
        <div className="actions-row" title={t("gm.actions.upkeep.hint")}>
          <span>{t("gm.actions.upkeep")}</span>
          <input className="session-input-text actions-num" placeholder="—" aria-label={t("gm.actions.upkeep")} value={a.upkeep?.[0]?.formula ?? ""}
                 onChange={e => { const v = e.target.value, rest = a.upkeep?.slice(1) ?? [];
                   const all = v ? [{ ...a.upkeep?.[0], resource: a.upkeep?.[0]?.resource ?? costOf(filledAction(a, rules).cost?.[0]) ?? resources[0] ?? "PM", formula: v }, ...rest] : rest;
                   put({ upkeep: all.length ? all : undefined }); }} />
          {a.upkeep?.[0] && pick(a.upkeep[0].resource, resources, v => put({ upkeep: v ? at(a.upkeep!, 0, { resource: v }) : undefined }), t("chat.spendResource"))}
        </div>
        {(!!a.hold || holds.length > 0) && (
          <div className="actions-row" title={t("gm.actions.hold.hint")}>
            <span>{t("gm.actions.hold")}</span>
            {pick(a.hold, holds.map(h => h.name), v => put({ hold: v }), t("gm.actions.hold"))}
          </div>
        )}
        <div className="actions-row" title={t("gm.actions.whenHit.hint")}>
          <span>{t("gm.actions.whenHit")}</span>
          <select className="select-dropdown" aria-label={t("gm.actions.whenHit")} value={a.whenHit?.does ?? ""}
                  onChange={e => { const does = e.target.value as HitReaction | ""; put({ whenHit: does ? { does, ...(does !== "half" && a.whenHit?.by ? { by: a.whenHit.by } : {}) } : undefined }); }}>
            <option value="">—</option>
            {HIT_REACTIONS.map(o => <option key={o} value={o}>{t(`gm.actions.whenHit.${o}`)}</option>)}
          </select>
          {a.whenHit && a.whenHit.does !== "half" && (
            <input className="session-input-text actions-dice" placeholder="2+%Con" aria-label={t("gm.actions.whenHit.by")} title={t("gm.actions.whenHit.by")} value={a.whenHit.by ?? ""}
                   onChange={e => put({ whenHit: { ...a.whenHit!, by: e.target.value || undefined } })} />
          )}
        </div>
        <div className="actions-row" title={t("gm.actions.uses.hint")}>
          <span>{t("gm.actions.uses")}</span>
          <input type="number" className="session-input-text actions-num" min={0} max={USES_MAX} placeholder="—" aria-label={t("gm.actions.uses")} value={a.uses?.n ?? ""}
                 onChange={e => { const n = Math.min(USES_MAX, Math.round(Number(e.target.value))); put({ uses: n >= 1 ? { n, per: a.uses?.per ?? "scene" } : undefined }); }} />
          {a.uses && (
            <select className="select-dropdown" aria-label={t("gm.actions.uses.per")} value={a.uses.per} onChange={e => put({ uses: { ...a.uses!, per: e.target.value as UsesPer } })}>
              {USES_PER.map(p => <option key={p} value={p}>{t(`gm.actions.uses.${p}`)}</option>)}
            </select>
          )}
        </div>

        <fieldset className="actions-list">
          <legend>{t("gm.actions.steps")}</legend>
          {a.steps.map((s, i) => (
            <div key={i} className="actions-row action-step">
              <span className="action-step-n">{i + 1}.</span>
              <select className="select-dropdown" aria-label={t("gm.actions.steps")} value={s.do} onChange={e => putStep(i, { do: e.target.value as ActionStep["do"] })}>
                {STEP_KINDS.map(k => <option key={k} value={k}>{t(`gm.actions.do.${k}`)}</option>)}
              </select>
              {s.do === "atk" && <input className="session-input-text actions-dice" placeholder={t("gm.actions.hit")} title={t("gm.actions.hit")} value={s.hit ?? ""} onChange={e => putStep(i, { hit: e.target.value || undefined })} />}
              {(s.do === "atk" || s.do === "heal") && <input className="session-input-text actions-dice" placeholder="2d8+%Sabedoria" title={t("gm.actions.dice")} value={s.formula ?? s.dice ?? ""} onChange={e => putStep(i, { dice: e.target.value || undefined, formula: undefined })} />}
              {(a.resist || s.save === false) && s.do !== "say" && s.do !== "save" && <label className="gp-check" title={t("gm.actions.noSave.hint")}><input type="checkbox" checked={s.save === false} onChange={e => putStep(i, { save: e.target.checked ? false : undefined })} /> {t("gm.actions.noSave")}</label>}
              <input className="session-input-text" placeholder={t(s.do === "say" ? "gm.actions.words" : "gm.actions.label")} value={s.label ?? ""} onChange={e => putStep(i, { label: e.target.value || undefined })} />
              <button type="button" className="grey-button btn-compact" aria-label={t("gm.actions.up")} disabled={!i} onClick={() => put({ steps: up(a.steps, i) })}>↑</button>
              <Remove onClick={() => put({ steps: without(a.steps, i) })} />
            </div>
          ))}
          <Add label={t("gm.actions.step")} onClick={() => put({ steps: [...a.steps, { do: "atk" }] })} />
        </fieldset>
        <CastOptions options={a.options ?? []} props={optionProps(a, rules, effects)} unit={costOf(filledAction(a, rules).cost?.[0]) ?? t("gm.actions.cost")} set={options => put({ options: options.length ? options : undefined })} />
        <label>{t("gm.actions.text")}
          <textarea className="session-input-text" rows={3} value={b.text} maxLength={2000} onChange={e => setB(x => ({ ...x, text: e.target.value }))} />
        </label>
        <label title={t("sheets.changesHint")}>{t("workshop.field.changes")}
          <textarea className="session-input-text" rows={2} value={b.gives ?? ""} maxLength={4000} placeholder={t("sheets.changesExample").replace(/ ⏎ /g, "\n")} onChange={e => setB(x => ({ ...x, gives: e.target.value }))} />
        </label>
        <GrantsEditor draft={b.grants ?? draftOf(undefined)} library={library} set={grants => setB(x => ({ ...x, grants }))} />

        <div className="action-preview" aria-label={t("gm.actions.preview")}>
          {actionLines(b.label, a, rules, unit).map((l, i) => <p key={i}>{l}</p>)}
        </div>
        <div className="actions-row">
          <button type="button" className="gold-button" onClick={save}>{t(kept ? "gm.actions.update" : "gm.actions.save")}</button>
          <button type="button" className="grey-button" onClick={() => void copy().catch(e => toast((e as Error).message, "err"))}>{t("gm.actions.copy")}</button>
          <button type="button" className="grey-button" onClick={() => setB(emptyBuilt())}>{t("gm.actions.clear")}</button>
        </div>
      </div>
    </Section>
  );
}

/** What an option row may change: one of the kind's fields, one of its cost lines, or (actions with no kind) cost, dice and DC. */
type OptionProp = { key: string; label: string; options?: string[] };
const PROP_FIELD = "f:", PROP_COST = "c:";

/** The option's rows: [property key, value]. */
function optionRows(o: CastOption): [string, string][] {
  return [
    ...(o.cost !== undefined ? [["cost", o.cost] as [string, string]] : []),
    ...Object.entries(o.costs ?? {}).map(([k, v]) => [PROP_COST + k, v] as [string, string]),
    ...Object.entries(o.fields ?? {}).map(([k, v]) => [PROP_FIELD + k, String(v)] as [string, string]),
    ...(o.dice !== undefined ? [["dice", o.dice] as [string, string]] : []),
    ...(o.perDie !== undefined ? [["perDie", o.perDie] as [string, string]] : []),
    ...(o.dc !== undefined ? [["dc", o.dc] as [string, string]] : []),
    ...(o.effects !== undefined ? [["effects", o.effects] as [string, string]] : []),
    ...(o.resisted !== undefined ? [["resisted", o.resisted] as [string, string]] : []),
  ];
}
/** The option with these rows (and its name, step, max as they were). */
function rowsOption(o: CastOption, rows: [string, string][]): CastOption {
  const { cost: _c, costs: _cs, fields: _f, dice: _d, perDie: _p, dc: _dc, effects: _e, resisted: _r, ...rest } = o;
  const out: CastOption = { ...rest };
  for (const [k, v] of rows) {
    if (k === "cost") out.cost = v;
    else if (k === "dice") out.dice = v;
    else if (k === "perDie") out.perDie = v;
    else if (k === "dc") out.dc = v;
    else if (k === "effects") out.effects = v;
    else if (k === "resisted") out.resisted = v;
    else if (k.startsWith(PROP_COST)) out.costs = { ...out.costs, [k.slice(PROP_COST.length)]: v };
    else if (k.startsWith(PROP_FIELD)) out.fields = { ...out.fields, [k.slice(PROP_FIELD.length)]: v };
  }
  if (out.dice === undefined && out.perDie === undefined) delete out.step;
  return out;
}

/** What may be added when it's cast (aprimoramentos, upcasting): rows, each changing one property, taken up to `max` times. */
function CastOptions({ options, props, unit, set }: { options: CastOption[]; props: OptionProp[]; unit: string; set: (o: CastOption[]) => void }) {
  const put = (i: number, patch: Partial<CastOption>) => set(at(options, i, patch));
  const putRows = (i: number, rows: [string, string][]) => set(options.map((o, j) => (j === i ? rowsOption(o, rows) : o)));
  return (
    <fieldset className="actions-list">
      <legend>{t("chat.cast.options")}</legend>
      {options.map((o, i) => {
        const rows = optionRows(o), used = rows.map(r => r[0]);
        const firstCost = props.find(p => p.key.startsWith(PROP_COST));          // an old "cost" row pays the first cost line
        const free = props.filter(p => !used.includes(p.key) && !(p === firstCost && used.includes("cost")));
        const label = (k: string) => props.find(p => p.key === k)?.label ?? (k === "cost" ? firstCost?.label ?? t("gm.actions.option.cost") : k.replace(/^[fc]:/, ""));
        return (
          <div key={i} className="action-option">
            <div className="actions-row">
              <input className="session-input-text" placeholder={t("gm.actions.name")} aria-label={t("gm.actions.name")} value={o.name} maxLength={40} onChange={e => put(i, { name: e.target.value })} />
              <input className="session-input-text actions-num actions-option-max" placeholder="1" title={t("gm.actions.option.max")} aria-label={t("gm.actions.option.max")}
                     value={o.max ?? ""} onChange={e => { const v = e.target.value.trim(), n = Number(v);
                       put(i, { max: !v ? undefined : Number.isFinite(n) ? (n > 1 ? Math.min(MAX_OPTION_TIMES, Math.round(n)) : undefined) : v }); }} />
              <Remove onClick={() => set(without(options, i))} />
            </div>
            {rows.map(([k, v], r) => {
              const prop = props.find(p => p.key === k), list = `option-${i}-${r}`;
              return (
                <div key={k} className="actions-row actions-sub">
                  <select className="select-dropdown" aria-label={t("gm.actions.option.prop")} value={k}
                          onChange={e => putRows(i, rows.map((x, y) => (y === r ? [e.target.value, x[1]] : x)))}>
                    <option value={k}>{label(k)}</option>
                    {free.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select>
                  <input className="session-input-text actions-dice" aria-label={label(k)} title={t(k === "effects" ? "gm.actions.option.effectsHint" : k === "resisted" ? "gm.actions.resisted.hint" : "gm.actions.option.value")} placeholder={k === "dice" ? "+1d6" : k === "effects" || k === "resisted" ? "" : "+1"}
                         list={prop?.options ? list : undefined} value={v} onChange={e => putRows(i, rows.map((x, y) => (y === r ? [x[0], e.target.value] : x)))} />
                  {prop?.options && <datalist id={list}>{prop.options.map(x => <option key={x} value={x} />)}</datalist>}
                  {(k === "dice" || (k === "perDie" && !used.includes("dice"))) && (
                    <select className="select-dropdown" aria-label={t("gm.actions.option.step")} value={o.step ?? ""} onChange={e => put(i, { step: (e.target.value || undefined) as CastOption["step"] })}>
                      <option value="">{t("gm.actions.option.anyStep")}</option>
                      <option value="atk">{t("gm.actions.do.atk")}</option>
                      <option value="heal">{t("gm.actions.do.heal")}</option>
                    </select>
                  )}
                  <Remove onClick={() => putRows(i, rows.filter((_, y) => y !== r))} />
                </div>
              );
            })}
            {!!free.length && rows.length < 10 && (
              <div className="actions-row actions-sub">
                <select className="select-dropdown" aria-label={t("gm.actions.option.add")} value="" onChange={e => e.target.value && putRows(i, [...rows, [e.target.value, ""]])}>
                  <option value="">+ {t("gm.actions.option.add")}</option>
                  {free.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </div>
            )}
            {rows.some(r => r[1]) && <small className="drawer-hint">{optionText(o, unit, t("gm.actions.dc"), t("gm.actions.resisted"), t("gm.actions.perDie"))}{o.max !== undefined && o.max !== 1 ? ` (x${o.max})` : ""}</small>}
          </div>
        );
      })}
      <Add label={t("gm.actions.enhance")} onClick={() => set([...options, { name: newName(t("gm.actions.enhance"), options) }])} />
    </fieldset>
  );
}

/** The rows' properties for this action: its kind's fields (or its own), its cost lines, and cost, dice and DC when it has no kind. */
function optionProps(a: Action, rules: ActionRules, effects: string[]): OptionProp[] {
  const kind = actionKind(rules, a.kind), filled = filledAction(a, rules);
  const fields: OptionProp[] = (kind?.fields ?? Object.keys(a.fields ?? {}).map((name): ActionFieldDef => ({ name, type: "text" })))
    .filter(f => f.role !== "react")
    .map(f => ({ key: PROP_FIELD + f.name, label: f.name, ...(f.type === "choice" ? { options: [...(actionList(rules, f.list)?.options.map(o => o.name) ?? []), "+1", "-1"] } : {}) }));
  const costs: OptionProp[] = [...new Set((filled.cost ?? []).map(c => c.resource))].map(r => ({ key: PROP_COST + r, label: `${t("gm.actions.cost")}: ${costName(r)}` }));
  const loose: OptionProp[] = [
    ...(!costs.length ? [{ key: "cost", label: t("gm.actions.option.cost") }] : []),
    { key: "dice", label: t("gm.actions.option.dice") }, { key: "perDie", label: t("gm.actions.option.perDie") }, { key: "dc", label: t("gm.actions.option.dc") },
    ...(effects.length ? [{ key: "effects", label: t("gm.actions.option.effects"), options: effects }, { key: "resisted", label: t("gm.actions.resisted"), options: effects }] : []),
  ];
  return [...fields, ...costs, ...loose];
}

/** The game's kept actions: found by name or kind, loaded into the builder, copied as sheet entries, taken out. */
function Library({ rules, editing, keep, load }: { rules: ActionRules; editing: string; keep: (l: LibraryAction[]) => void; load: (x: LibraryAction) => void }) {
  const [find, setFind] = useState(""), [kind, setKind] = useState("");
  const all = rules.library, kindOfItem = (x: LibraryAction) => (typeof x.action.kind === "string" ? x.action.kind : "");
  const kinds = [...new Set(all.map(kindOfItem).filter(Boolean))];
  const words = find.trim().toLowerCase();
  const shown = all.filter(x => (!kind || kindOfItem(x) === kind) && (!words || x.label.toLowerCase().includes(words) || (x.text ?? "").toLowerCase().includes(words)));
  const [notice, setNotice] = useState<Notice | null>(null);
  const take = (text: string) => {
    let found: LibraryAction[];
    try { found = actionsInJson(text); } catch { return setNotice({ kind: "err", text: t("gm.actions.import.notJson") }); }
    if (!found.length) return setNotice({ kind: "err", text: t("gm.actions.import.none") });
    const got = mergeLibrary(all, found);
    if (got.added + got.replaced) keep(got.list);
    setNotice({ kind: got.added + got.replaced ? "ok" : "err", text: [
      t("gm.actions.import.done", { added: got.added, replaced: got.replaced }),
      got.left ? t("gm.actions.import.left", { n: got.left }) : "",
    ].filter(Boolean).join(" ") });
  };
  const dropped = async (f: File) => {
    if (f.size > IMPORT_BYTES) return setNotice({ kind: "err", text: t("gm.actions.import.tooBig") });
    take(await f.text());
  };
  const picked = async (id: number) => take(await libText(id));
  const copy = async (x: LibraryAction) => {
    await navigator.clipboard.writeText(JSON.stringify(entryOfAction(x.label, cleanAction(x.action) ?? { steps: [] }, rules, x.text, cleanPassive(x.passive)), null, 2));
    toast(t("gm.actions.copied"), "ok");
  };
  return (
    <Section id="system-action-library" title={`${t("gm.actions.library")} (${all.length})`}>
      <div className="system-form system-files action-library">
      <DropZone className="system-drop" accept={IMPORT} aria-label={t("gm.actions.import.drop")} onFile={f => void dropped(f)}>
        <span>{t("gm.actions.import.drop")}</span>
      </DropZone>
      <LibraryRow kinds={["json"]} onPick={id => picked(id)} />
      <InlineNotice notice={notice} />
      {!all.length ? <p className="drawer-hint">{t("gm.actions.library.empty")}</p> : (<>
        <div className="actions-row">
          <input className="session-input-text" type="search" placeholder={t("gm.actions.library.find")} aria-label={t("gm.actions.library.find")}
                 value={find} onChange={e => setFind(e.target.value)} />
          {kinds.length > 1 && (
            <select className="select-dropdown" aria-label={t("gm.actions.kind")} value={kind} onChange={e => setKind(e.target.value)}>
              <option value="">{t("gm.actions.library.allKinds")}</option>
              {kinds.map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          )}
        </div>
        <ul className="action-library-items">
          {shown.map(x => (
            <li key={x.label} className={x.label.toLowerCase() === editing.trim().toLowerCase() ? "actions-row editing" : "actions-row"}>
              <button type="button" className="action-library-name" title={t("gm.actions.library.edit")} onClick={() => load(x)}>
                {x.label}{kindOfItem(x) && <small> {kindOfItem(x)}</small>}
              </button>
              <button type="button" className="grey-button btn-compact" title={t("gm.actions.copy")} aria-label={t("gm.actions.copy")}
                      onClick={() => void copy(x).catch(e => toast((e as Error).message, "err"))}>⧉</button>
              <Remove onClick={() => { if (confirm(t("gm.actions.library.remove", { name: x.label }))) keep(all.filter(y => y !== x)); }} />
            </li>
          ))}
        </ul>
      </>)}
      </div>
    </Section>
  );
}

const IMPORT = "application/json,.json,text/plain,.txt", IMPORT_BYTES = 4 * 1024 * 1024;

const noSheet = (ref: string): number => { throw new FormulaError("name", ref); };

/** The action as a book writes it: name and kind, each field, cost, resistance, then each step. A formula that needs the
 *  sheet stays as written; one of the action's own fields alone is worked out ("pick(%Círculo, 1, 3, 6)" → 3). */
export function actionLines(label: string, raw: Action, rules: ActionRules, unit: string): string[] {
  const a = filledAction(raw, rules), kind = actionKind(rules, a.kind);
  const look = actionLookup(a, noSheet, optionNumber(rules, a));
  const worked = (text: string) => {
    try { const s = calc(text, look); return sumHasDice(s) ? text : String(Math.round(s.k * 100) / 100); } catch { return text; }
  };
  const facts = (kind?.fields ?? []).filter(f => a.fields?.[f.name] !== undefined).map(f => {
    const v = String(a.fields![f.name]);
    const n = f.role === "range" ? optionNumber(rules, a)(f.name, v) : undefined;
    return `${f.name}: ${f.type === "formula" ? worked(v) : v}${n ? ` (${n} ${unit})` : ""}`;
  });
  workCosts(a, look);
  const cost = (a.cost ?? []).map(c => `${c.value ?? c.formula} ${costResource(c)}${c.most ? ` (${t("gm.actions.most")}: ${c.max ?? c.most})` : ""}`).join(", ");
  const spends = (a.spend ?? []).map(x => `${x.n ?? x.formula} ${x.from ?? x.column}`).join(", ");
  const upkeep = (a.upkeep ?? []).map(c => `${c.value ?? c.formula} ${costResource(c)}`).join(", ");
  const dcField = kind?.fields.find(f => f.role === "dc" && a.resist?.dc === `%{${f.name}}`);
  const dc = a.resist?.dc && worked(dcField ? String(a.fields?.[dcField.name] ?? a.resist.dc) : a.resist.dc);
  const resist = a.resist ? `${t("gm.actions.resist")}: ${a.resist.save}${dc ? ` (${t("gm.actions.dc")} ${dc})` : ""}${a.resist.onSuccess ? `, ${t(`gm.actions.onSuccess.${a.resist.onSuccess}`)}` : a.resist.outcome ? `, ${a.resist.outcome}` : ""}` : "";
  const steps = a.steps.map((s, i) => `${i + 1}. ${t(`gm.actions.do.${s.do}`)}${s.hit ? ` ${s.hit} →` : ""}${s.formula ?? s.dice ? ` ${s.formula ?? s.dice}` : ""}${s.label ? ` ${s.label}` : ""}${s.save === false ? ` · ${t("gm.actions.noSave").toLowerCase()}` : ""}`);
  const options = (a.options ?? []).map(o => `+ ${o.name}: ${optionText(o, costOf(a.cost?.[0]) ?? t("gm.actions.cost"), t("gm.actions.dc"), t("gm.actions.resisted"), t("gm.actions.perDie"))}${o.max !== undefined && o.max !== 1 ? ` (x${o.max})` : ""}`);
  const hitBy = a.whenHit ? `${t("gm.actions.whenHit")}: ${t(`gm.actions.whenHit.${a.whenHit.does}`)}${a.whenHit.by ? ` ${worked(a.whenHit.by)}` : ""}` : "";
  const uses = a.uses ? `${t("gm.actions.uses")}: ${a.uses.n}/${t(`gm.actions.uses.${a.uses.per}`)}` : "";
  return [label.trim() || t("gm.actions.noName"), a.kind ?? "", facts.join(" · "), cost && `${t("gm.actions.cost")}: ${cost}`, spends && `${t("gm.actions.spends")}: ${spends}`, upkeep && `${t("gm.actions.upkeep")}: ${upkeep}`, a.hold ? `${t("gm.actions.hold")}: ${a.hold}` : "", resist, a.resisted ? `${t("gm.actions.resisted")}: ${a.resisted}` : "", hitBy, uses, ...steps, ...options].filter(Boolean);
}

/** What a cost line pays with, as the action now says it (a field's resource as its value). */
const costOf = (c: ActionCost | undefined) => (c ? costResource(c) : undefined);
