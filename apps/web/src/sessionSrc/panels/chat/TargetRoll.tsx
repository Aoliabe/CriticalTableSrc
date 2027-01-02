// TargetRoll.tsx — the pop-up of "/r atk", "/r heal", "/r effect" and "/r save". An attack or a healing goes on targets (click tokens, or pick an
// area drawn on the map: those in it, and no others while it stands), on the resource picked (with those soaked before it), with effects to put on them; effects alone (no dice, no test) go on targets the same way; a saving throw is only its test.
// Any of them may cost the one who rolls some of a resource (mana, HP…): once, or each of their turns while the effects or the kept area last.
// A kept area starts with the tokens in it as targets; others may be added, and are reached once they come in. Esc closes it.
import { useEffect, useMemo, useRef, useState } from "react";
import { bonusOf as bonusOfRoll, netLuck, CHECK_EXAMPLE, checkRoll, readRoll, skillOf, testOf, cleanWords, FACTORS, SAVE_OUTCOMES, outcomeLists, saveOutcomeOf, MAX_COSTS, costsWithin, MAX_DAMAGE_PARTS, MAX_TARGETS, canAddEffects, critMultipliesAll, critOf, critPutsFor, criticalDamage, ownCritical, fixedPart, formulasOf, formulasText, mainDice, isArea, sheetRoll, type Luck, LIMITS, costsOf, refsOf, runsTable, textParams, threats, turnPlan, varKey, type Vars } from "@criticaltable/shared";
import { AreaShapes } from "../adventure/Tools";
import attackIcon from "../../../../assets/attackIcon.png";
import healIcon from "../../../../assets/healIcon.png";
import effectIcon from "../../../../assets/effectIcon.png";
import saveIcon from "../../../../assets/onlyJesusSavesIcon.png";
import areasIcon from "../../../../assets/areasIcon.png";
import targetIcon from "../../../../assets/targetIcon.png";
import minimizeIcon from "../../../../assets/minimizeIcon.png";
import expandIcon from "../../../../assets/expandIcon.png";
import implodeIcon from "../../../../assets/implodeIcon.png";
import { IconButton } from "../../../ui/IconButton";
import { useAction } from "../../../ui/useAction";
import { tokensIn } from "../../engine/tools/drawings";
import { bonusText, degreeText, luckText, withBonus, type ExtraDamage } from "../../../shared/effectMods";
import { selectedToken } from "../../engine/tokens/selection";
import { answerOpposed, answerSave, askedLuck, attackWith, changeToken, diceOnSheet, extraDamage, marksOn, removeDrawing, rollOnTargets, rollerLuck, say, spendCells, spendReaction, taggedBonus, withEffects } from "../../store/actions";
import { reactionsOfToken, sheetOfToken, type Reaction } from "../sheets/sheetValues";
import { reactionText } from "./RollResult";
import { socket } from "../../network/sockets";
import { wrongText } from "../../../ui/sheets/JsonSheetForm";
import { FormulaError, calc, sumText } from "../../../shared/sheet/formula";
import { saidInLibrary } from "../../../shared/sheet/action";
import type { Rollable, SheetEffect } from "../../../shared/sheet/types";
import { aim, hideAim, limitTargets, openChat, mayEdit, ownResources, pickTool, setTargets, table, tableRules, toggleTarget, type Aim } from "../../store/tableStore";
import { useTable } from "../../store/useTable";
import { takenFrom } from "../../store/attackParts";
import { t as tr, tEvery } from "../../../i18n/i18n";
import { costName } from "../../../shared/turnWords";

export function TargetRoll({ at }: { at: Aim }) {
  const [way, setWay] = useState(at.way);
  // compact (the first look): the basics; expanded adds extra damage, effects, costs, critical, the target list
  const [big, setBig] = useState(!!at.large), hidden = useTable(s => s.aimHidden);
  const minimize = () => { hideAim(true); if (matchMedia("(max-width: 640px)").matches) openChat(false); };
  const [base, setDice] = useState(at.dice);
  const rolls = useTable(s => s.system.rolls), from = useTable(s => s.system.targets);
  // the test before a sheet's roll is picked: a pool or a number to be under has none to guess
  const plain = rolls.way === "total" ? mainDice(rolls) : "", example = plain ? "" : checkRoll(rolls, CHECK_EXAMPLE[rolls.way]);
  const [attack, setAttack] = useState(() => at.hit || plain);
  // the attack's critical: the main dice from this number (or up to it, rolling under), and what it multiplies by; from the
  // system, or the sheet's attack picked (or clicked on the sheet)
  const criticals = useTable(s => s.system.criticals), pool = rolls.way === "pool", [lowest, highest] = threats(rolls);
  const critFor = (r?: { threat?: number; times?: number }) => critOf(criticals, { threat: r?.threat ?? 20, times: r?.times ?? 2 });
  const [threat, setThreat] = useState(() => critFor(at).threat), [times, setTimes] = useState(() => critFor(at).times);
  // who attacks: a token of a character the user controls (the selected one, at first); its sheet's rolls the master allows
  const all = useTable(s => s.tokens), role = useTable(s => s.role);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mayEdit depends on the role
  const mine = useMemo(() => Object.values(all).filter(x => x.character && mayEdit(x)), [all, role]);
  const [roller, setRoller] = useState<string | null>(() => {
    const p = selectedToken();
    return mine.find(x => x.id === at.roller)?.id ?? mine.find(x => x.id === p)?.id ?? mine[0]?.id ?? null;
  });
  // what the roll costs the roller's turn (System -> Turn economy), remembered for this roll's name
  const turns = useTable(s => s.system.turns), costKey = `ct-turn-cost:${at.label || way}`;
  const actionRules = useTable(s => s.system.actions), plan = useMemo(() => turnPlan(turns, actionRules), [turns, actionRules]);
  const offered = useMemo(() => costsOf(plan).map(p => p.id), [plan]);
  const offer = (c: string | null | undefined) => (c ? offered.find(x => x.toLowerCase() === c.toLowerCase()) : undefined);
  // the lists pinned to the pop-up (System -> Actions), each picked or not; the action cast picks some. The turn list's pick is the turn cost.
  const pinned = actionRules.lists.filter(l => l.pin), [picks, setPicks] = useState<Record<string, string>>(() => {
    // a maneuver named as an option of a pinned list ("Agarrar") picks it
    const said = at.vs?.length ? at.label.split(": ").pop()!.trim().toLowerCase() : "", named = said ? pinned.flatMap(l => { const o = l.options.find(x => x.name.toLowerCase() === said); return o ? [[l.name, o.name]] : []; }) : [];
    return { ...Object.fromEntries(named), ...at.picks };
  });
  const turnPick = turns.list ? Object.entries(at.picks ?? {}).find(([l]) => l.toLowerCase() === turns.list.toLowerCase())?.[1] : undefined;
  // the action's turn cost comes first; else the one last used for this roll's name
  const [turnCost, setTurnCost] = useState<string>(() => offer(turnPick) ?? offer(at.setup?.turn) ?? offer(localStorage.getItem(costKey)) ?? offered[0] ?? "action");
  const pick = (list: string, option: string) => {
    setPicks(all => { const { [list]: _, ...rest } = all; return option ? { ...rest, [list]: option } : rest; });
    if (turns.list && list.toLowerCase() === turns.list.toLowerCase() && offer(option)) setTurnCost(offer(option)!);
  };
  const pickedOptions = Object.values(picks).filter(Boolean);
  /** What the roller's size adds to a roll of these names for this one only: its picks and tags, or those of the roll it answers. */
  const forThis = (names: string[]) => taggedBonus(roller ?? "", names.filter(Boolean), [...pickedOptions, ...tagged, ...(at.answer?.tags ?? [])]);
  // only players' turns are counted: the master's monsters and NPCs aren't
  const counted = turns.mode !== "off" && !!roller && !runsTable(role);
  const costsTurn = counted && way !== "save";
  const [sheet, setSheet] = useState<Rollable[]>([]);
  // a name's number on the roller's sheet, for formulas ("1d20+%Luta")
  const [numberOf, setNumberOf] = useState<(name: string) => number | undefined>(() => () => undefined);
  useEffect(() => {
    setSheet([]);
    setNumberOf(() => () => undefined);
    if (!roller) return;
    let gone = false;
    const load = () => sheetOfToken(roller).then(r => { if (!gone) { setSheet(r.rollables); setNumberOf(() => r.numberOf); } }, () => !gone && setSheet([]));
    // read again when the roller's sheet changes while this is open (an attack added during play)
    const changed = (d: { character: number }) => { if (d.character === table.getState().tokens[roller]?.character) void load(); };
    void load();
    socket.on("sheet:values", changed);
    return () => { gone = true; socket.off("sheet:values", changed); };
  }, [roller]);
  const same = (a: string, b: string) => a.trim().normalize("NFC").toLowerCase() === b.trim().normalize("NFC").toLowerCase();
  /** A sheet roll goes by the name the System gives, or by its short name on the sheet ("FOR" for "Força"). */
  const called = (r: Rollable, name: string) => same(name, r.label) || !!r.aka?.some(a => same(name, a));
  const named = (labels: string[]) => {
    const found = sheet.filter(r => r.roll && r.kind !== "damage" && labels.some(l => called(r, l)));
    // a name the sheet has only as a number (an attribute): the table's dice plus its value, as it is now
    const numbers = labels.filter(l => !found.some(r => called(r, l))).flatMap((l): Rollable[] => {
      const n = numberOf(l);
      return n === undefined ? [] : [{ field: { name: l, page: 0, rect: [0, 0, 0, 0], text: "", uses: [] }, label: l, kind: "roll", roll: `${mainDice(rolls)}${n < 0 ? n : `+${n}`}` }];
    });
    return [...found, ...numbers];
  };
  // answering an opposed roll: the sheet rolls it may be made with (Luta, Atletismo), not the saves
  const answeringVs = at.answer?.vs;
  const attacks = named(from.attackFrom), adds = named(from.damageFrom), saves = named(answeringVs ?? from.saveFrom);
  const [withAttack, setWithAttack] = useState(""), [withDamage, setWithDamage] = useState("");
  const pickAttack = (label: string) => {
    setWithAttack(label);
    const r = attacks.find(x => x.label === label), c = critFor(r);
    setAttack(r ? opposing || !roller ? checkOf(r) : testOf(rolls, attackWith(r, roller).roll) : plain);
    setThreat(c.threat);
    setTimes(c.times);
  };
  // a saving throw: the table's dice and the bonus of the save picked ("/r save Fortitude" picks it once the sheet is read)
  const [test, setTest] = useState(plain), [withSave, setWithSave] = useState("");
  // a save may cost the roller's reaction; remembered for that save's name
  const reactKey = (label: string) => `ct-save-reaction:${label}`;
  const [reacts, setReacts] = useState(() => localStorage.getItem(reactKey(at.label)) === "1");
  const pickSave = (label: string) => {
    setWithSave(label);
    setReacts(localStorage.getItem(reactKey(at.label || label)) === "1");
    const r = saves.find(x => x.label === label);
    setTest(r ? checkOf(r) : plain);
  };
  // the roller's sheet entries that add to its saves when hit (Vestimenta da Fé): ticked, they add and are paid
  const [boosts, setBoosts] = useState<Reaction[]>([]), [boosted, setBoosted] = useState<string[]>([]);
  useEffect(() => {
    let on = true;
    if (way === "save" && roller) reactionsOfToken(roller).then(r => on && setBoosts(r.filter(x => x.does === "save" && x.n)), () => {});
    return () => { on = false; };
  }, [way, roller]);
  /** The ticked boosts: paid by the roller's token; what they add, and their names. */
  const boost = async (): Promise<{ add: number; names: string[] }> => {
    const picked = boosts.filter(b => boosted.includes(b.name)), tk = roller ? table.getState().tokens[roller] : undefined;
    if (!picked.length || !tk) return { add: 0, names: [] };
    await payFrom(tk, picked.flatMap(b => b.costs));
    const n = picked.reduce((k, b) => k + (b.n ?? 0), 0);
    return { add: n, names: picked.map(b => b.name) };
  };
  useEffect(() => {
    // an opposed roll's answer: the one of its names with the best bonus on the sheet
    const best = answeringVs ? [...saves].sort((a, b) => skillOf(checkOf(b)) + forThis([b.label]).bonus - skillOf(checkOf(a)) - forThis([a.label]).bonus)[0] : undefined;
    const asked = best ?? (at.way === "save" && at.label ? saves.find(x => same(x.label, at.label)) : undefined);
    if (asked && !withSave) pickSave(asked.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the roller's sheet is read
  }, [sheet]);
  // what the roll costs the roller: so much of a resource, once or each of its turns (while the effects or the kept area last)
  // (`resources`: those its token has, by its kind)
  const every = useTable(s => s.resources), rolling = roller ? table.getState().tokens[roller] : undefined, resources = rolling ? ownResources(rolling) : every;
  type Cost = { n: number; res: number; each: boolean };
  // a sheet entry's cost comes filled in (its resource by name; one the table hasn't is left out)
  const [costs, setCosts] = useState<Cost[]>(() => (at.costs ?? []).flatMap(c => {
    const r = resources.find(x => same(x.name, c.resource));
    return r ? [{ n: c.value, res: r.id, each: !!c.each }] : [];
  }).slice(0, MAX_COSTS));
  const cost = (i: number, patch: Partial<Cost>) => setCosts(all => all.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  // what it takes from the number columns of that token's sheet (ammo, charges)
  const [fromCells, setFromCells] = useState({ of: roller, spend: at.spend ?? [] }), cells = fromCells.of === roller ? fromCells.spend : [];
  const setCells = (spend: typeof cells) => setFromCells({ of: roller, spend });
  const paid = () => costs.filter(c => c.n > 0 && resources.some(r => r.id === c.res));
  /** Takes the costs from a token, and returns what was paid: all of it, or (those who run the table: no limit) what it has. */
  const payFrom = async <C extends { n: number; res: number }>(tk: { id: string; name: string; res: Record<string, { v: number | null; m: number | null }> }, all: C[]): Promise<C[]> => {
    const pays = costsWithin(all, tk.res), short = pays.findIndex((c, i) => c.n < all[i]!.n), paid = pays.filter(c => c.n);
    if (short >= 0 && !runsTable(role)) throw new Error(tr("chat.notEnough", { name: tk.name || "Token", n: pays[short]!.n, res: resources.find(x => x.id === pays[short]!.res)?.name ?? "" }));
    const res = { ...tk.res };
    for (const c of paid) { const cur = res[c.res]!; res[c.res] = { ...cur, v: (cur.v ?? cur.m ?? 0) - c.n }; }
    if (paid.length) await changeToken(tk.id, { res });
    return paid;
  };
  /** Without targets, the roller's token pays here, once; what the roll's label tells of it. */
  const spend = async (): Promise<string> => {
    const tk = roller ? table.getState().tokens[roller] : undefined, all = paid(), takes = cells.filter(c => c.n > 0);
    if (!tk) return "";
    const took = takes.length ? await spendCells(tk.id, takes) : "";
    if (takes.length) setCells([]);                // once, if what follows is refused
    return [...(all.length ? await payFrom(tk, all) : []).map(c => tr("chat.spent", { n: c.n, res: resources.find(x => x.id === c.res)!.name })), took].filter(Boolean).join(" · ");
  };
  /** A sheet roll's modifier ("+7" of "1d20+7", "7" or "+7"), with the token's effects: what it adds to the table's dice or the damage. */
  const bonusOf = (r: Rollable | undefined) => {
    const roll = r && roller ? withEffects(r, roller).rollable.roll.replace(/\s/g, "") : "";
    const n = Number(/^[+-]?\d+$/.test(roll) ? roll : /[+-]\d+$/.exec(roll)?.[0] ?? 0);
    return n ? (n > 0 ? `+${n}` : `${n}`) : "";
  };
  /** A sheet roll as the table's check, with the token's effects. */
  const checkOf = (r: Rollable) => testOf(rolls, roller ? withEffects(r, roller).rollable.roll : "");
  const who = (id: string) => { setCritTyped(null); setFxOff([]); setRoller(id); setFromSheet(""); setWithAttack(""); setWithDamage(""); setWithSave(""); setAttack(plain); setTest(plain); };
  const types = useTable(s => s.system.targets.types);
  const [factors, setFactors] = useState<Record<string, number>>({});
  const elements = useTable(s => s.system.targets.elements), known = useTable(s => s.system.effects);
  // the damage, in parts: each its dice and a damage type ("t:Slashing") or element ("e:Fire"); the first part's dice are `base`
  // (`more` starts with the attack's own extra damage)
  type Part = { kind: string; dice: string; /** the attack's extra damage of a type of its own */ typed?: true };
  /** A damage type or element by its name (a sheet attack's `type`), as the picker holds it; "" when the system hasn't it. */
  const kindOf = (name?: string) => {
    const t = name ? types.find(x => same(x, name)) : undefined, e = name && !t ? elements.find(x => same(x, name)) : undefined;
    return t ? `t:${t}` : e ? `e:${e}` : "";
  };
  const [kind, setKind] = useState(() => kindOf(at.setup?.type)), [more, setMore] = useState<Part[]>(() => [...(at.extra ? [{ kind: kindOf(at.extraType) || kindOf(at.setup?.type), dice: at.extra, ...(kindOf(at.extraType) ? { typed: true as const } : {}) }] : []), ...(at.parts ?? []).map(p => ({ kind: kindOf(p.kind), dice: p.dice }))]), [noDamage, setNoDamage] = useState(at.setup?.hurts === false);
  // the damage's type on a critical, instead of its own ("": the same): the attack's, else the system's (System -> Criticals)
  const critKindOf = (name?: string) => kindOf(name) || kindOf(criticals.type);
  const [critKind, setCritKind] = useState(() => critKindOf(at.setup?.critType));
  const part = (i: number, patch: Partial<Part>) => setMore(all => all.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const kindName = (k: string) => k.slice(2);
  const asksStack = useTable(s => s.system.targets.stacking === "ask"), [stack, setStack] = useState(true);
  // attack tags (melee, magic…, from System -> Damage): the targets' rules may be about them, or let them past
  const tags = useTable(s => s.system.targets.tags), tagsNamed = (names?: string[]) => tags.filter(x => names?.some(y => same(x, y)));
  const [tagged, setTagged] = useState<string[]>(() => tagsNamed(at.setup?.tags));
  // how much of the targets' flat reduction it ignores (999: all)
  const [pierce, setPierce] = useState(String(at.setup?.pierce ?? "")), reduces = useTable(s => s.system.targets.armorDoes === "flat" || s.system.targets.rules.some(r => r.kind === "reduce"));
  const [saved, setSaved] = useState<string[]>([]);
  // what an attack is compared to: the table's defenses, the action's or sheet attack's when it names one of them
  const defenses = useTable(s => s.system.targets.defense), defends = defenses.length > 0;
  const defenseNamed = (name?: string) => (name ? defenses.find(x => same(x, name)) : undefined) ?? defenses[0] ?? "";
  const [against, setAgainst] = useState(() => defenseNamed(at.setup?.defense));
  // an opposed roll (a maneuver): the targets roll one of these against the test, higher wins; no defense, no critical
  const [vsText, setVsText] = useState(() => at.vs?.join(", ") ?? ""), vs = vsText.split(",").map(x => x.trim()).filter(Boolean).slice(0, 6), opposing = vs.length > 0;
  // a pool or a roll under a number says by itself if it hits, with no defense to beat
  const byItself = rolls.way !== "total", tested = defends || opposing || byItself, critical = rolls.way === "under" || (defends && !pool);
  // the save against the roll and what it puts on: its name, asked of the targets; rolled by them (System -> Rolls), also its DC and what a success does; an action's resistance fills it
  const asksSave = from.saveBy === "targets";
  const [saveName, setSaveName] = useState(at.resist?.save ?? ""), [saveDc, setSaveDc] = useState(at.resist?.dc ?? "");
  // "" the table's rule, none, half, or "o:" and an outcomes list's option (System -> Lists)
  const [saveOn, setSaveOn] = useState(() => at.resist?.onSuccess === "none" || at.resist?.onSuccess === "half" ? at.resist.onSuccess : at.resist?.outcome ? `o:${at.resist.outcome}` : "");
  // the effect left on who resists, instead of the roll's
  const [resisted, setResisted] = useState(at.resisted ?? "");
  // and by how far its save passed or failed (System -> Rolls "Degrees of a save"): the effect each degree puts instead
  const [byDegree, setByDegree] = useState<{ degree: string; effect: string }[]>(at.degrees ?? []);
  const degreeEffects = from.degrees.flatMap(d => { const x = byDegree.find(y => same(y.degree, d.name)); return x?.effect ? [{ degree: d.name, name: x.effect }] : []; });
  // the roller keeps it going (System -> Effects "Held by the caster"): what it puts on ends with that
  const holds = useTable(s => s.system.holds), [hold, setHold] = useState(at.hold ?? "");
  const outcomes = useMemo(() => { const names = outcomeLists(tableRules()).flatMap(l => l.options.map(o => o.name));
    return at.resist?.outcome && !names.includes(at.resist.outcome) ? [at.resist.outcome, ...names] : names; }, [at.resist?.outcome]);
  const saveOutcome = () => {
    if (!saveOn.startsWith("o:")) return saveOn ? { onSuccess: saveOn as (typeof SAVE_OUTCOMES)[number] } : {};
    const name = saveOn.slice(2), o = name === at.resist?.outcome ? { name, left: at.resist.left, effects: at.resist.effects } : saveOutcomeOf(tableRules(), name);
    return o ? { outcome: o.name, ...(o.left ? { left: o.left } : {}), ...(o.effects ? { effects: o.effects } : {}) } : {};
  };
  const targets = useTable(s => s.targets), tokens = useTable(s => s.tokens), drawings = useTable(s => s.drawings);
  const usable = useMemo(() => every.filter(r => r.target), [every]);
  // what it damages (or heals): one resource; one the system soaks first (Temp HP before HP) takes those before it along
  const [hit, setHit] = useState<number | null>(() => (at.setup?.resource ? usable.find(r => same(r.name, at.setup!.resource!)) : undefined)?.id ?? usable[0]?.id ?? null), soak = from.soak;
  const picked = useMemo(() => takenFrom(usable, hit, soak), [usable, hit, soak]);
  // the areas icon: pick a shape and draw an area on the map; the tokens in it are the targets, and no others while it stands
  const area = useTable(s => s.aimArea), drawing = useTable(s => s.tool === "area"), [choosing, setChoosing] = useState(false);
  // the area drawn for this roll goes with the pop-up, unless "keep area"; "follow me": one drawn from a token follows it (an aura), and stays
  const [keepArea, setKeepArea] = useState(false), [drawnArea, setDrawnArea] = useState<string | null>(null);
  // "only inside area": the kept area's effects work only on the turns their bearer stands in it
  const [onlyInside, setOnlyInside] = useState(false);
  // "reach anyone who enters": not only the targets picked (those in it now and not picked are spared)
  const [anyone, setAnyone] = useState(false);
  const [followMe, setFollowMe] = useState(false), followed = useRef(table.getState().areaFollows);
  const keep = (on: boolean) => { setKeepArea(on); if (on) limitTargets(null); };
  const follow = (on: boolean) => { setFollowMe(on); if (on) keep(true); table.setState({ areaFollows: on || followed.current, followToken: on ? roller : null }); };
  useEffect(() => { if (followMe) table.setState({ followToken: roller }); }, [roller, followMe]);
  // the area an earlier step of the cast drew may be this roll's too; `ours`: one kept by such a step isn't taken away
  const castArea = useTable(s => s.castArea), before = at.cast && castArea ? drawings.find(d => d.id === castArea.id) : undefined, ours = useRef(false);
  const drop = (id: string | null) => { if (id && !ours.current) removeDrawing(id).catch(() => {}); };
  /** The tokens in it are the targets: kept, any picked too; else no others. */
  const useArea = (id: string, kept: boolean) => {
    setDrawnArea(id);
    if (kept) setTargets([...new Set([...tokensIn(id), ...table.getState().targets])]);
    else limitTargets(tokensIn(id));
    setChoosing(false);
    if (table.getState().tool === "area") pickTool(null);
  };
  const sameArea = () => {
    if (!before || !castArea) return;
    if (!keepArea) drop(drawnArea);
    ours.current = castArea.kept;
    table.setState({ castArea: null });
    if (castArea.kept) { setKeepArea(true); setOnlyInside(!!before.inside); }
    useArea(before.id, castArea.kept || keepArea);
  };
  const seen = useRef(new Set(drawings.map(d => d.id)));
  useEffect(() => {
    const me = table.getState().myKey, fresh = drawings.find(d => !seen.current.has(d.id) && isArea(d.kind) && d.owner === me);
    drawings.forEach(d => seen.current.add(d.id));
    if (!fresh || !choosing) return;
    if (!keepArea) drop(drawnArea);                                        // a new area for the roll: the last one goes
    ours.current = false;
    useArea(fresh.id, keepArea);
  }, [drawings, choosing]);
  const drawArea = () => {
    if (area) return limitTargets(null);
    const on = choosing && drawing;
    setChoosing(!on);
    pickTool(on ? null : "area");
  };
  // each effect's turns: a number, dice ("1d4", rolled when it lands), or none; the master's effect gives its duration
  // `with`: what the action's options put on along with it (it ends with it)
  // `crit`: only on those a critical hits
  type Picked = { name: string; turns: string; with?: string[]; crit?: boolean };
  const along = (name: string): Pick<Picked, "with"> => {
    const more = (at.with ?? []).flatMap(n => known.find(k => same(k.name, n))?.name ?? []).filter(n => !same(n, name));
    return more.length ? { with: more } : {};
  };
  /** A sheet attack's effects, those the table has (by name), when this person may put effects on; turns as the sheet says, or the effect's own. */
  const effectsOf = (list?: SheetEffect[]): Picked[] => (canAddEffects(role) ? (list ?? []).flatMap(x => {
    const k = known.find(y => same(y.name, x.name));
    return k ? [{ name: k.name, turns: x.turns ?? at.lasts ?? k.duration ?? "", ...(x.crit ? { crit: true } : {}) }] : [];
  }).slice(0, 5) : []);
  const [effects, setEffects] = useState<Picked[]>(() => effectsOf(at.setup?.effects).map((e, i) => (i || e.crit ? e : { ...e, ...along(e.name) })));
  // the effects it ends on its targets, by name or tag, with commas
  const [ends, setEnds] = useState(() => (canAddEffects(role) ? (at.setup?.remove ?? []).join(", ") : ""));
  const removes = cleanWords(ends, LIMITS.effectName);
  const firstEffect = () => {
    if (removes.length) return;
    const name = known.find(k => same(k.name, at.label))?.name ?? known[0]?.name;     // "/r effect Net" picks it
    if (name && !effects.length) { setEffects([{ name, turns: lasts(name), ...along(name) }]); saidOf(name, at.action === undefined); }
  };
  useEffect(() => { if (way === "effect") firstEffect(); }, [way]);
  // opened with effects (a spell's step, an attack's): the save its action doesn't say, as the system's library has it
  // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening only
  useEffect(() => { if (effects[0]) saidOf(effects[0].name, false); }, []);
  const lasts = (name: string) => at.lasts ?? known.find(k => k.name === name)?.duration ?? "";
  /**
   * What the system's library says of the action that puts an effect on fills what isn't said here: its save and what's left on who
   * resists. An effect picked by hand (`picked`) brings the costs of the action of its name too (rows not there yet); an action
   * being used charges its own, and only its library's each-turn cost is added, when it has none.
   */
  const filledSave = useRef<{ save: string; dc: string; on: string; resisted: string } | null>(null);
  const saidOf = (name: string, picked: boolean) => {
    const rules = tableRules(), look = (ref: string) => { const v = valueOf(ref); if (v === undefined) throw new FormulaError("name", ref); return v; };
    const own = at.action ? saidInLibrary(rules, at.action, look, holds) : undefined, said = own ?? saidInLibrary(rules, name, look, holds);
    if (picked) setHold(said?.hold ?? ""); else if (said?.hold && at.action !== undefined) setHold(h => h || said.hold!);
    // what an effect picked before filled goes with it
    const was = filledSave.current, mine = !!was && was.save === saveName && was.resisted === resisted;
    if (at.save === false && !picked) { /* a step with no save of its own */ }
    else if (!saveName.trim() || mine) {
      const r = said?.resist, o = r?.outcome ? `o:${r.outcome}` : r?.onSuccess === "none" || r?.onSuccess === "half" ? r.onSuccess : "";
      filledSave.current = { save: r?.save ?? "", dc: r?.dc ?? "", on: o, resisted: said?.resisted ?? "" };
      setByDegree(said?.degrees ?? []);
      setSaveName(r?.save ?? ""); setSaveDc(r?.dc ?? ""); setSaveOn(o); setResisted(said?.resisted ?? "");
    } else if (!resisted && said?.resisted && same(said.resist?.save ?? saveName, saveName)) setResisted(said.resisted);
    // (a cast already going has its each-turn cost)
    const going = !!at.cast && !!roller && !!tokens[roller]?.effects?.some(e => e.id === at.cast);
    const adds = (said?.costs ?? []).filter(c => picked || (c.each && at.action !== undefined && !going));
    if (adds.length) setCosts(all => {
      const out = [...all];
      if (!picked && out.some(x => x.each)) return all;
      for (const c of adds) {
        const r = resources.find(x => same(x.name, c.resource));
        if (r && out.length < MAX_COSTS && !out.some(x => x.res === r.id && x.each === !!c.each)) out.push({ n: c.value, res: r.id, each: !!c.each });
      }
      return out;
    });
  };
  // what the effects' formulas ask of the roller ("5+%CHA"): a resource's value, or a sheet roll's fixed part; one it hasn't counts 0
  const made = (name: string) => known.find(k => same(k.name, name));
  const refs = (name: string) => [made(name), made(resisted), ...degreeEffects.map(d => made(d.name))].flatMap(formulasOf).flatMap(refsOf);
  const valueOf = (ref: string): number | undefined => {
    const own = Object.entries(at.given ?? {}).find(([k]) => same(k, ref));     // the action's own field first (Bênção's Bônus)
    if (own) return own[1];
    const tk = roller ? tokens[roller] : undefined, r = resources.find(x => same(x.name, ref)), v = tk && r ? tk.res[r.id] : undefined;
    if (v && (v.v ?? v.m) !== null) return (v.v ?? v.m)!;
    const n = numberOf(ref);
    if (n !== undefined) return n;
    const roll = sheet.find(x => x.roll && called(x, ref));
    return roll ? fixedPart(roll.roll) : undefined;
  };
  /** a parameter's default, when neither the action nor the sheet gives it */
  const byDefault = (ref: string, name: string) => [made(name), made(resisted), ...degreeEffects.map(d => made(d.name))].flatMap(m => m?.params ?? []).find(p => same(p.name, ref))?.default;
  // the effects' parameters of words ("Elemento"): typed here, else the action's field of that name, else the parameter's own
  const [said, setSaid] = useState<Record<string, string>>({});
  const wordsOf = (name: string) => textParams(made(name));
  const wordOf = (p: string, name: string) => said[varKey(p)] ?? Object.entries(at.texts ?? {}).find(([k]) => same(k, p))?.[1] ?? wordsOf(name).find(x => same(x.name, p))?.text ?? "";
  const textsFor = (names: string[]) => Object.fromEntries(names.flatMap(name => wordsOf(name).map(p => [varKey(p.name), wordOf(p.name, name)] as const)).filter(([, v]) => v.trim()));
  const varsOf = (names: string[]): Vars => Object.fromEntries(names.flatMap(name => refs(name).flatMap(n => { const v = valueOf(n) ?? byDefault(n, name); return v === undefined ? [] : [[varKey(n), v]]; })));
  /** What's typed in a dice box, with the roller's numbers in it ("1d20+%Luta" → "1d20+12"); without a % it's as typed. */
  const solve = (text: string): string => {
    if (!text.includes("%")) return text;
    try { return sumText(calc(text, ref => { const v = valueOf(ref); if (v === undefined) throw new FormulaError("name", ref); return v; })); }
    catch (err) { throw new Error(err instanceof FormulaError ? wrongText(err) : String(err)); }
  };
  /** Under a box with a formula: what it comes to, or why it can't. */
  const came = (text: string) => {
    if (!text.includes("%")) return null;
    try { return <small className="target-roll-formula">= {solve(text)}</small>; }
    catch (err) { return <small className="target-roll-formula lacks">{(err as Error).message}</small>; }
  };
  const leave = useRef(() => {});
  leave.current = () => {
    if (table.getState().tool === "area") pickTool(null);
    // a cast's next steps may use it again: its panel takes it away
    const now = table.getState(), mine = !!at.cast && now.casting?.key === at.cast;
    if (drawnArea && mine) {
      if (now.castArea && !now.castArea.kept) removeDrawing(now.castArea.id).catch(() => {});
      table.setState({ castArea: { id: drawnArea, kept: keepArea || ours.current } });
    } else if (!keepArea) drop(drawnArea);
    if (followMe) table.setState({ areaFollows: followed.current, followToken: null });
    aim(null);
  };
  const close = () => leave.current();
  // an attack of the roller's sheet (kind "attack"), picked under "who rolls": it fills the test, critical, damage and costs as the sheet says
  const system = useTable(s => s.system), sheetAttacks = sheet.filter(r => r.kind === "attack");
  const [label, setLabel] = useState(at.label), [fromSheet, setFromSheet] = useState("");
  useEffect(() => {
    const asked = at.label ? sheetAttacks.find(r => at.label.endsWith(`: ${r.label}`)) : undefined;      // opened from the sheet's attack
    setFromSheet(asked?.label ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the roller's sheet is read
  }, [sheet]);
  const pickSheetAttack = (name: string) => {
    setFromSheet(name);
    const hit = sheetAttacks.find(r => r.label === name);
    if (!hit || !roller) return;
    const hurt = sheet.find(r => r.kind === "damage" && r.of === name), c = critFor(hit), setup = hit.setup ?? {};
    setWay("hurt");
    setLabel(`${tokens[roller]?.name || "Token"}: ${name}`.slice(0, 90));
    setAttack(hit.roll ? diceOnSheet(withEffects(hit, roller).rollable, system) : plain);
    setNoTest(!hit.roll || setup.test === false);
    setThreat(c.threat);
    setTimes(c.times);
    setWithAttack(""); setWithDamage(""); setKind(kindOf(setup.type)); setCritKind(critKindOf(setup.critType)); setAgainst(defenseNamed(setup.defense)); setMore([]); setFxOff([]); setCritTyped(null); setCritOwn(setup.critDamage ?? ""); setTagged(tagsNamed(setup.tags)); setPierce(String(setup.pierce ?? ""));
    setDice(hurt ? withEffects(hurt, roller).rollable.roll : "");
    setNoDamage(!hurt || setup.hurts === false);
    const puts = effectsOf(setup.effects);
    setEffects(puts);
    if (puts[0]) saidOf(puts[0].name, false);
    if (offer(setup.turn)) setTurnCost(offer(setup.turn)!);
    setCosts((hit.cost ?? []).flatMap(x => { const r = resources.find(y => same(y.name, x.resource)); return r ? [{ n: x.value, res: r.id, each: !!x.each }] : []; }).slice(0, MAX_COSTS));
    setCells(hit.spend ?? []);
  };
  const [noTest, setNoTest] = useState(at.setup?.test === false);
  // what the roller's effects add to its attacks as damage of its own type ("+1d6 Fire"): on a roll with a test to hit (an action
  // that has none, a fireball, isn't an attack), each with an × to leave it out
  const [fxOff, setFxOff] = useState<string[]>([]), fxKey = (x: { name: string; type: string }) => `${x.name}|${x.type}`;
  const attacking = way === "hurt" && !noDamage && !opposing && !noTest && (defends ? at.action === undefined || !!at.hit || !!fromSheet || !!withAttack : !!at.hit || !!fromSheet || (byItself && !!withAttack));
  // (and what the effects on its targets add to it, for those alone: a mark)
  const fxDamage: (ExtraDamage & { only?: string[] })[] = attacking && roller ? [...extraDamage(roller, fromSheet), ...marksOn(targets, roller, tagged)]
    .filter(x => !fxOff.includes(fxKey(x))).slice(0, Math.max(0, MAX_DAMAGE_PARTS - 1 - more.length)) : [];
  // the damage of a critical (the first part's): filled by the system's rule (System -> Criticals) until the user types one; empty: the damage times the multiplier
  const [critTyped, setCritTyped] = useState<string | null>(null);
  // (or by the attack itself, when its sheet says what its critical rolls or adds)
  const [critOwn, setCritOwn] = useState(at.setup?.critDamage ?? "");
  const critAuto = (() => {
    const first = base.trim() || more.map(p => p.dice.trim()).find(Boolean);
    if (noDamage || !first) return "";
    try {
      const damage = `${solve(first)}${bonusOf(adds.find(x => x.label === withDamage))}`, own = critOwn && ownCritical(damage, critOwn, criticals.effect, times);
      return own || (criticals.effect === "total" ? "" : criticalDamage(damage, criticals.effect, times).roll);
    } catch { return ""; }
  })();
  const critDice = critTyped ?? critAuto;
  // advantage or disadvantage on the attack's or the save's test (when the system allows it): its main dice, rolled one more, keep the best or the worst
  const mayLuck = useTable(s => s.system.rolls.advantage), [luck, setLuck] = useState<Luck>(null);
  // and what the roller's effects say of it, by the roll's names; what's on each target the server adds
  const luckNames = way === "save" ? [withSave, at.answer ? at.label : ""] : opposing ? [withAttack, fromSheet] : [withAttack, fromSheet, ...tEvery("effects.attackRolls")];
  const fxLuck = roller ? rollerLuck(roller, luckNames.filter(Boolean)) : null, clicked = askedLuck(luck);
  const lucks = { better: clicked.better + (fxLuck?.better ?? 0), worse: clicked.worse + (fxLuck?.worse ?? 0) }, net = netLuck(rolls, lucks);
  // ("+7" typed is a check, as in the chat; "45" or "6" too, in a pool or under a number)
  const asCheck = (typed: string) => readRoll(rolls, typed);
  /** Where the higher total wins, a test typed as plain numbers ("25", "10+7") is its result: what it comes to; null: it's rolled. */
  const resultOf = (typed: string) => {
    try { const t = asCheck(solve(typed)); return rolls.way === "total" && /^\d+(\s*[+-]\s*\d+)*$/.test(t) ? bonusOfRoll(t) : null; }
    catch { return null; }
  };
  /** Under a test's box: its result, when it won't be rolled; else what its formula comes to. */
  const cameTest = (typed: string) => {
    const n = resultOf(typed);
    return n === null ? came(typed) : <small className="target-roll-formula">{tr("chat.fixedResult", { n })}</small>;
  };
  // what the roller's size adds to this test alone (System -> Lists, a "Modifies" column "only for"); the entries the action's test names count while it's theirs
  const testNames = way === "save" ? luckNames : [...luckNames, ...(!withAttack && !fromSheet && roller === at.roller ? at.tests ?? [] : [])], sized = forThis(testNames);
  const withSize = (dice: string, typed: string) => (resultOf(typed) === null ? withBonus(dice, sized.bonus) : dice);
  const sizeNote = (typed: string) => !!sized.bonus && !!typed.trim() && resultOf(typed) === null && <small className="target-roll-formula">{bonusText(sized)}</small>;
  const withLuck = (typed: string) => (net ? sheetRoll(rolls, asCheck(typed), net) : asCheck(typed));
  const testHint = rolls.way === "total" ? tr("chat.fixedHint") : undefined;
  const luckRow = (dice: string) => mayLuck && (
    <div className="target-roll-row target-roll-line" role="radiogroup" aria-label={tr("chat.luck")}>
      {([[null, "chat.luckNormal"], ["dis", "sheets.disadvantage"], ["adv", "sheets.advantage"]] as const).map(([l, key]) => (
        <button key={key} type="button" role="radio" aria-checked={luck === l} className={`grey-button target-roll-luck ${l ?? "normal"}${luck === l ? " on" : ""}`}
                onClick={() => setLuck(l)}>{tr(key)}</button>
      ))}
      {!!fxLuck?.from.length && <small className="target-roll-formula">{luckText(fxLuck)}</small>}
      {!!net && dice.trim() && resultOf(dice) === null && <small className="target-roll-formula">{withLuck(dice) === asCheck(dice) ? tr("chat.luckNotMain") : withLuck(dice)}</small>}
    </div>
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !table.getState().aimHidden) close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const { run, busy, notice } = useAction(async (withTargets: boolean) => {
    // an attack with no targets still rolls its test (unless "no test"): the server shows both, its critical, and takes its costs
    const sends = withTargets || (way === "hurt" && tested && !opposing && !noTest && !!solve(attack).trim());
    const spent = sends && way !== "save" ? "" : await spend(), told = (name: string) => [name, pickedOptions.join(", "), spent].filter(Boolean).join(" · ");
    if (way === "save") {
      if (counted && turns.reactions !== 0) {
        localStorage.setItem(reactKey(at.label || withSave), reacts ? "1" : "0");
        if (reacts) await spendReaction(roller!);
      }
      const b = await boost(), dice = withSize(withBonus(withLuck(solve(test)), b.add), test);
      if (at.answer?.vs) await answerOpposed(at.answer.msg, at.answer.token, dice, withSave);
      else if (at.answer) await answerSave(at.answer.msg, at.answer.token, dice);
      else {
        const label = [told(at.label || withSave), ...b.names].filter(Boolean).join(" · ");
        await say(`/r ${dice}${label ? ` ${label}` : ""}`, at.secret, undefined, true);
      }
      return close();
    }
    // an attack's damage: its parts, each rolled apart (what the sheet adds goes on the first); or none, only effects (a heal too: an aura)
    const alone = way === "effect", names = effects.filter(e => e.name.trim()).map(e => e.name).join(", ");
    const said = told(alone ? label && label !== at.label ? label : names || label : label), hurts = way === "hurt", none = noDamage || alone;
    const [head, ...own] = (hurts ? [{ kind, dice: base }, ...more] : [{ kind: "", dice: base }] as Part[]).map(p => ({ ...p, dice: solve(p.dice.trim()) })).filter(p => p.dice && !none);
    // a critical multiplies the other parts or not, as System -> Criticals says; those of effects have their own setting there
    const rest: (Part & { once?: true; only?: string[] })[] = [...own.map(p => (critMultipliesAll(criticals.effect) || (p.typed && criticals.extra) ? p : { ...p, once: true as const })), ...(head ? fxDamage : []).map(x => ({ kind: kindOf(x.type), dice: x.dice, ...(criticals.extra ? {} : { once: true as const }), ...(x.only ? { only: x.only } : {}) }))];
    const dice = head ? `${head.dice}${hurts ? bonusOf(adds.find(x => x.label === withDamage)) : ""}` : "";
    const attacks = hurts && tested && (opposing || !noTest) && withSize(asCheck(solve(attack)), attack);
    const dc = asksSave && saveDc.trim() ? Number(solve(saveDc.trim())) : NaN, saving = asksSave && !opposing && saveName.trim() && Number.isFinite(dc);
    // the effects keep the action's DC, as it stands here
    const typed = saveDc.trim() ? Number(solve(saveDc.trim())) : NaN, keptDc = Number.isFinite(typed) ? Math.round(typed) : at.dc;
    const put = effects.filter(e => e.name.trim() && (!e.crit || mayCrit)), putNames = [...put.flatMap(e => [e.name, ...(e.with ?? [])]), ...critPuts.map(e => e.name)];
    const saveFor = !opposing && way !== "heal" && saveName.trim() ? { save: saveName.trim(), ...(resisted ? { onSave: resisted } : {}), ...(degreeEffects.length ? { onDegree: degreeEffects } : {}) } : {};
    if (!sends) await say(`/r ${[dice, ...rest.map(p => p.dice)].join("+")}${said ? ` ${said}` : ""}`, at.secret);
    else {
      if (costsTurn) localStorage.setItem(costKey, turnCost);
      await rollOnTargets({ way: alone ? "hurt" : way, dice, label: said, ...(attacks && (lucks.better || lucks.worse) ? { luck: lucks } : {}), ...(attacks && opposing ? { attack: attacks, vs } : attacks ? { attack: attacks, ...(defenses.length > 1 && rolls.way !== "under" ? { defense: against } : {}), ...(pool ? {} : { crit: { threat, times, ...(head && critDice.trim() ? { dice: solve(critDice.trim()) } : {}), ...(head && critKind ? { type: kindName(critKind) } : {}) } }) } : {}), ...(none ? { noDamage: true } : {}),
      ...(head?.kind.startsWith("t:") ? { type: kindName(head.kind) } : head?.kind.startsWith("e:") ? { element: kindName(head.kind) } : {}),
      ...((hurts && head && tagged.length) || pickedOptions.length ? { tags: [...(hurts && head ? tagged.filter(x => tags.includes(x)) : []), ...pickedOptions] } : {}), ...(hurts && head && Number(pierce) > 0 ? { pierce: Number(pierce) } : {}),
      ...(rest.length ? { more: rest.map(p => ({ dice: p.dice, ...(p.kind ? { kind: kindName(p.kind) } : {}), ...(p.once ? { once: p.once } : {}), ...(p.only ? { only: p.only } : {}) })), ...(asksStack ? { stack } : {}) } : {}), factors,
      saved: withTargets ? saved.filter(id => table.getState().targets.includes(id)) : [], targets: withTargets ? table.getState().targets.slice(0, MAX_TARGETS) : [], resources: picked,
      effects: [...put.map(e => ({ name: e.name, turns: e.turns.replace(/\s/g, "") || null, ...(e.with ? { with: e.with } : {}), ...(e.crit ? { crit: true } : {}), ...saveFor })), ...critPuts.map(e => ({ name: e.name, turns: e.turns.replace(/\s/g, "") || null, crit: true }))], ...(put.length && keptDc !== undefined ? { dc: keptDc } : {}), ...(mayEffect && removes.length ? { remove: removes } : {}), vars: varsOf(putNames),
      ...(Object.keys(textsFor(putNames)).length ? { texts: textsFor(putNames) } : {}), ...(at.secret ? { secret: true } : {}),
      ...(saving ? { save: { name: saveName.trim(), dc: Math.round(dc), ...saveOutcome() } } : {}),
      ...(roller ? { roller } : {}), ...(costsTurn ? { cost: turnCost } : {}), ...(roller && cells.some(c => c.n > 0) ? { spend: cells.filter(c => c.n > 0) } : {}), ...(paid().length ? { costs: paid().map(c => ({ res: c.res, n: c.n, ...(c.each && lasting ? { each: true } : {}) })) } : {}), ...(roller && (lasting || at.cast) && hold ? { hold, ...(!effects.length && at.lasts ? { lasts: at.lasts.replace(/\s/g, "") } : {}) } : {}), ...(roller && (lasting || hold) && at.cast ? { cast: at.cast } : {}),
      ...(withTargets && keepArea && drawnArea ? { area: drawnArea, later: table.getState().targets.filter(id => !tokensIn(drawnArea).includes(id)),
        ...(anyone ? { anyone: true, spare: tokensIn(drawnArea).filter(id => !table.getState().targets.includes(id)) } : {}), ...(onlyInside && effects.some(e => e.name.trim()) ? { inside: true } : {}) } : {}) });
    }
    close();
  }, err => err.message);

  // a cost each turn needs something that lasts: effects, or a kept area
  const lasting = way !== "save" && (effects.length > 0 || keepArea);
  const fx = (i: number, patch: Partial<Picked>) => setEffects(all => all.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const shown = targets.filter(id => tokens[id]);

  // a damage part's type or element (from System -> Damage)
  const pickKind = (value: string, set: (k: string) => void, label = "chat.damageType", none = elements.length ? "chat.typeOrElement" : "chat.damageType") => (types.length > 0 || elements.length > 0) && (
    <select className="select-dropdown" aria-label={tr(label)} title={label === "chat.damageType" ? undefined : tr(label)} value={value} onChange={e => set(e.target.value)}>
      <option value="">{tr(none)}</option>
      {types.length > 0 && <optgroup label={tr("chat.damageType")}>{types.map(x => <option key={x} value={`t:${x}`}>{x}</option>)}</optgroup>}
      {elements.length > 0 && <optgroup label={tr("chat.element")}>{elements.map(x => <option key={x} value={`e:${x}`}>{x}</option>)}</optgroup>}
    </select>
  );
  const kinds = pickKind(kind, setKind), mayCrit = way === "hurt" && critical && !noTest && !opposing;
  // what every critical puts on (System -> Criticals), unless the attack has its own; each with an × to leave it out
  const critPuts = mayCrit && canAddEffects(role) ? critPutsFor(criticals, effects).flatMap(p => {
    const k = made(p.name);
    return k && !fxOff.includes(fxKey({ name: k.name, type: "crit" })) ? [{ name: k.name, turns: p.turns ?? k.duration ?? "" }] : [];
  }).slice(0, Math.max(0, 5 - effects.length)) : [];
  const filled = !noDamage && (!!base.trim() || (way === "hurt" && more.some(p => p.dice.trim())));
  const alone = way === "effect", mayEffect = canAddEffects(role) && known.length > 0;

  return (
    <div className={way === "save" ? "target-roll" : big ? "target-roll target-roll-wide" : "target-roll target-roll-small"} role="dialog" aria-label={tr("chat.rollOnTargets")} hidden={hidden}>
      <div className="target-roll-bar">
        <div className="target-roll-way">
          <IconButton icon={attackIcon} title={tr("chat.hurt")} aria-pressed={way === "hurt"} className={way === "hurt" ? "icon-button on" : "icon-button"} onClick={() => setWay("hurt")} />
          <IconButton icon={healIcon} title={tr("chat.heal")} aria-pressed={way === "heal"} className={way === "heal" ? "icon-button on" : "icon-button"} onClick={() => setWay("heal")} />
          {mayEffect && <IconButton icon={effectIcon} title={tr("chat.effects")} aria-pressed={alone} className={alone ? "icon-button on" : "icon-button"} onClick={() => setWay("effect")} />}
          <IconButton icon={saveIcon} title={tr("chat.save")} aria-pressed={way === "save"} className={way === "save" ? "icon-button on" : "icon-button"} onClick={() => setWay("save")} />
        </div>
        <span className="target-roll-corner">
          <IconButton icon={minimizeIcon} title={tr("chat.minimize")} onClick={minimize} />
          {way !== "save" && <IconButton icon={big ? implodeIcon : expandIcon} title={tr(big ? "chat.compact" : "chat.expand")} aria-pressed={big} onClick={() => setBig(!big)} />}
          <button type="button" className="drawer-close" title={tr("common.close")} aria-label={tr("common.close")} onClick={close}>×</button>
        </span>
      </div>
      <div className="target-roll-cols">
      <div className="target-roll-col">
        {mine.length > 0 && (
          <label className="target-roll-field">{tr("chat.roller")}
            <select className="select-dropdown" aria-label={tr("chat.roller")} value={roller ?? ""} onChange={e => who(e.target.value)}>
              {mine.map(x => <option key={x.id} value={x.id}>{x.name || "Token"}</option>)}
            </select>
          </label>
        )}
        {way === "hurt" && !alone && sheetAttacks.length > 0 && (
          <label className="target-roll-field">{tr("chat.sheetAttack")}
            <select className="select-dropdown" aria-label={tr("chat.sheetAttack")} value={fromSheet} onChange={e => pickSheetAttack(e.target.value)}>
              <option value="">{tr("chat.sheetAttackNone")}</option>
              {sheetAttacks.map(r => <option key={r.label} value={r.label}>{r.label}</option>)}
            </select>
          </label>
        )}
        {way === "save" && (
          <div className="target-roll-row"><span className="target-roll-caption">{tr(answeringVs ? "chat.opposedTest" : "chat.saveTest")}</span>
            {saves.length > 0 && (
              <select className="select-dropdown" aria-label={tr("chat.saveWith")} value={withSave} onChange={e => pickSave(e.target.value)}>
                <option value="">{tr("chat.saveWith")}</option>
                {saves.map(r => <option key={r.label} value={r.label}>{r.label}</option>)}
              </select>
            )}
            <input className="session-input-text" aria-label={tr("chat.saveTest")} placeholder={example || tr("chat.saveTest")} value={test} maxLength={LIMITS.chatText} title={testHint} onChange={e => setTest(e.target.value)} />
            {cameTest(test)}{sizeNote(test)}
          </div>
        )}
        {way === "save" && luckRow(test)}
        {way === "save" && boosts.map(b => (
          <label key={b.name} className="gp-check target-roll-check">
            <input type="checkbox" checked={boosted.includes(b.name)} onChange={e => setBoosted(all => (e.target.checked ? [...all, b.name] : all.filter(x => x !== b.name)))} /> {reactionText(b, resources)}
          </label>
        ))}
        {way === "save" && counted && turns.reactions !== 0 && (
          <label className="gp-check target-roll-check"><input type="checkbox" checked={reacts} onChange={e => setReacts(e.target.checked)} /> {tr("chat.saveReacts")}</label>
        )}
        {way === "hurt" && tested && (
          <div className="target-roll-row"><span className="target-roll-caption">{tr("chat.attackTest")}</span>
            {attacks.length > 0 && (
              <select className="select-dropdown" aria-label={tr("chat.attackWith")} value={withAttack} onChange={e => pickAttack(e.target.value)}>
                <option value="">{tr("chat.attackWith")}</option>
                {attacks.map(r => <option key={r.label} value={r.label}>{r.label}</option>)}
              </select>
            )}
          </div>
        )}
        {way === "hurt" && tested && (
          <div className="target-roll-row target-roll-line">
            <input className="session-input-text" aria-label={tr("chat.attack.roll")} placeholder={example || tr("chat.attack.roll")} value={attack} maxLength={LIMITS.chatText} disabled={noTest && !opposing} title={testHint} onChange={e => setAttack(e.target.value)} />
            {(opposing || !noTest) && <>{cameTest(attack)}{sizeNote(attack)}</>}
            {!opposing && <label className="gp-check target-roll-check"><input type="checkbox" checked={noTest} onChange={e => setNoTest(e.target.checked)} /> {tr("chat.noTest")}</label>}
          </div>
        )}
        {way === "hurt" && (big || opposing) && (
          <div className="target-roll-row target-roll-line" title={tr("chat.opposedBy.hint")}><span className="target-roll-caption">{tr("chat.opposedBy")}</span>
            <input className="session-input-text" list="target-roll-vs" aria-label={tr("chat.opposedBy")} placeholder={tr("chat.opposedBy.placeholder")} value={vsText} maxLength={200} onChange={e => setVsText(e.target.value)} />
            <datalist id="target-roll-vs">{from.attackFrom.map(x => <option key={x} value={x} />)}</datalist>
          </div>
        )}
        {way === "hurt" && defenses.length > 1 && rolls.way !== "under" && !noTest && !opposing && (
          <div className="target-roll-row"><span className="target-roll-caption">{tr("chat.target.against")}</span>
            <select className="select-dropdown" aria-label={tr("chat.target.against")} value={against} onChange={e => setAgainst(e.target.value)}>
              {defenses.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        )}
        {way === "hurt" && tested && (opposing || !noTest) && big && luckRow(attack)}
        {(asksSave || (mayEffect && effects.length > 0)) && !opposing && way !== "save" && way !== "heal" && (
          <div className="target-roll-row target-roll-line" title={tr("chat.targetSave.hint")}><span className="target-roll-caption">{tr("chat.targetSave")}</span>
            <input className="session-input-text" list="target-roll-saves" aria-label={tr("chat.targetSave")} placeholder={tr("chat.targetSave")} value={saveName} maxLength={40} onChange={e => setSaveName(e.target.value)} />
            <datalist id="target-roll-saves">{from.saveFrom.map(x => <option key={x} value={x} />)}</datalist>
            {asksSave && <>
            <input className="session-input-text target-roll-turns" aria-label={tr("chat.targetSave.dc")} placeholder={tr("chat.targetSave.dc")} value={saveDc} maxLength={LIMITS.chatText} onChange={e => setSaveDc(e.target.value)} />
            <select className="select-dropdown" aria-label={tr("gm.actions.onSuccess")} value={saveOn} onChange={e => setSaveOn(e.target.value)}>
              <option value="">{tr("chat.targetSave.rule")}</option>
              {SAVE_OUTCOMES.filter(x => x !== "partial").map(x => <option key={x} value={x}>{tr(`gm.actions.onSuccess.${x}`)}</option>)}
              {outcomes.map(x => <option key={x} value={`o:${x}`}>{x}</option>)}
            </select>
            {came(saveDc)}
            </>}
            {mayEffect && effects.length > 0 && saveName.trim() && (
              <select className="select-dropdown" aria-label={tr("gm.actions.resisted")} title={tr("gm.actions.resisted")} value={made(resisted)?.name ?? ""} onChange={e => setResisted(e.target.value)}>
                <option value="">{tr("chat.targetSave.leaves")}</option>
                {known.map(k => <option key={k.name} value={k.name}>{k.name}</option>)}
              </select>
            )}
          </div>
        )}
        {asksSave && big && mayEffect && effects.length > 0 && saveName.trim() && !opposing && way !== "save" && way !== "heal" && from.degrees.map(d => (
          <div key={d.name} className="target-roll-row"><span className="target-roll-caption" title={degreeText(d)}>{d.name}</span>
            <select className="select-dropdown" aria-label={d.name} title={degreeText(d)} value={made(degreeEffects.find(x => x.degree === d.name)?.name ?? "")?.name ?? ""}
                    onChange={e => setByDegree(all => [...all.filter(x => !same(x.degree, d.name)), ...(e.target.value ? [{ degree: d.name, effect: e.target.value }] : [])])}>
              <option value="">{tr("chat.targetSave.leaves.degree")}</option>
              {known.map(k => <option key={k.name} value={k.name}>{k.name}</option>)}
            </select>
          </div>
        ))}
        {way === "hurt" && critical && !noTest && !opposing && big && (
          <div className="target-roll-row target-roll-line"><span className="target-roll-caption">{tr("chat.critical")}</span>
            <input className="session-input-text target-roll-turns" type="number" min={lowest} max={highest} title={tr(rolls.way === "under" ? "chat.criticalUpTo" : "chat.criticalFrom")}
                   aria-label={tr(rolls.way === "under" ? "chat.criticalUpTo" : "chat.criticalFrom")} value={threat}
                   onChange={e => setThreat(Math.min(highest, Math.max(lowest, Math.round(Number(e.target.value) || highest))))} />
            <span>×</span>
            <input className="session-input-text target-roll-turns" type="number" min={1} max={10} title={tr("chat.criticalTimes")} aria-label={tr("chat.criticalTimes")} value={times}
                   onChange={e => setTimes(Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 2))))} />
          </div>
        )}
        {way === "hurt" && big && (
          // the attribute whose modifier the damage adds (System → "damage adds from"); one the roller's sheet hasn't can't be picked,
          // and with none named the row says where to name them
          <div className="target-roll-row target-roll-line"><span className="target-roll-caption">{tr("chat.damageAttribute")}</span>
            <select className="select-dropdown" aria-label={tr("chat.damageAdds")} value={withDamage} disabled={from.damageFrom.length === 0}
                    title={from.damageFrom.length === 0 ? tr("chat.damageAddsUnset") : undefined} onChange={e => setWithDamage(e.target.value)}>
              <option value="">{tr(from.damageFrom.length === 0 ? "chat.damageAddsUnset" : "chat.damageAddsNone")}</option>
              {from.damageFrom.map(name => {
                const r = adds.find(x => called(x, name));
                return r ? <option key={name} value={r.label}>{`${r.label} ${bonusOf(r) || "+0"}`}</option>
                         : <option key={name} value={name} disabled>{tr("chat.damageAddsMissing", { name })}</option>;
              })}
            </select>
          </div>
        )}
        {way !== "save" && (<>
        {!alone && <>
        <div className="target-roll-row target-roll-head">
          <span className="target-roll-caption">{tr(way === "hurt" ? "chat.damage" : "chat.healing")}</span>
          <label className="gp-check target-roll-check"><input type="checkbox" checked={noDamage} onChange={e => setNoDamage(e.target.checked)} /> {tr(way === "hurt" ? "chat.noDamage" : "chat.noHealing")}</label>
        </div>
        {!noDamage && <>
        <div className="target-roll-row target-roll-line">
          {way === "hurt" && kinds}
          <input className="session-input-text" aria-label={tr(way === "hurt" ? "chat.damage" : "chat.healing")} placeholder={tr(way === "hurt" ? "chat.damage" : "chat.healing")}
                 value={base} maxLength={LIMITS.chatText} onChange={e => setDice(e.target.value)} />
          {came(base)}
        </div>
        {way === "hurt" && critical && !noTest && !opposing && (big || !!critOwn) && (
          <div className="target-roll-row target-roll-line">
            <span className="target-roll-caption">{tr("chat.criticalDamage")}</span>
            {pickKind(critKind, setCritKind, "chat.critType", "chat.critType.same")}
            <input className="session-input-text" aria-label={tr("chat.criticalDamage")} title={tr("chat.criticalDamageHint")} placeholder={`×${times}`}
                   value={critDice} maxLength={LIMITS.chatText} onChange={e => setCritTyped(e.target.value)} />
            {critTyped !== null && critTyped !== critAuto && <button type="button" className="grey-button" title={tr("chat.criticalDamageAuto")} aria-label={tr("chat.criticalDamageAuto")} onClick={() => setCritTyped(null)}>↺</button>}
            {came(critDice)}
          </div>
        )}
        {way === "hurt" && big && more.map((p, i) => (
          <div key={i} className="target-roll-row target-roll-line">
            {pickKind(p.kind, k => part(i, { kind: k }))}
            <input className="session-input-text" aria-label={tr("chat.damage")} placeholder={tr("chat.damage")}
                   value={p.dice} maxLength={LIMITS.chatText} onChange={e => part(i, { dice: e.target.value })} />
            {came(p.dice)}
            <button type="button" className="grey-button" aria-label={tr("chat.removeDamage")} onClick={() => setMore(all => all.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        {fxDamage.map(x => (
          <div key={fxKey(x)} className="target-roll-row target-roll-line">
            <span>+{x.dice} {x.type} <small>({x.name}{x.only && targets.length > x.only.length ? `: ${x.only.map(id => tokens[id]?.name || "?").join(", ")}` : ""})</small></span>
            <button type="button" className="grey-button" aria-label={`${tr("chat.removeDamage")}: ${x.name}`} title={tr("chat.removeDamage")} onClick={() => setFxOff(all => [...all, fxKey(x)])}>×</button>
          </div>
        ))}
        {way === "hurt" && big && more.length + fxDamage.length < MAX_DAMAGE_PARTS - 1 && (
          <button type="button" className="grey-button" onClick={() => setMore(all => [...all, { kind: "", dice: "" }])}>+ {tr("chat.damage")}</button>
        )}
        {way === "hurt" && tags.length > 0 && (
          <div className="target-roll-row target-roll-tags" role="group" aria-label={tr("gm.attackTags")}>
            {tags.map(x => (
              <label key={x} className="gp-check target-roll-check"><input type="checkbox" checked={tagged.includes(x)}
                     onChange={e => setTagged(all => (e.target.checked ? [...all, x] : all.filter(y => y !== x)))} /> {x}</label>
            ))}
          </div>
        )}
        {way === "hurt" && ((big && reduces) || !!at.setup?.pierce || !!pierce) && (
          <label className="target-roll-row" title={tr("chat.pierceHint")}>{tr("chat.pierce")}
            <input className="session-input-text target-roll-turns" inputMode="numeric" maxLength={3} placeholder="0" value={pierce} onChange={e => setPierce(e.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        {way === "hurt" && big && asksStack && more.length + fxDamage.length > 0 && (
          <label className="gp-check target-roll-check"><input type="checkbox" checked={stack} onChange={e => setStack(e.target.checked)} /> {tr("chat.damageStacks")}</label>
        )}
        </>}
        </>}
        {mayEffect && (
          <div className="target-roll-effects">
            {(big ? effects : alone ? effects.slice(0, 1) : []).map((e, i) => (
              <div key={i} className="target-roll-row target-roll-effect">
                <select className="select-dropdown" aria-label={tr("chat.effectName")} value={e.name} onChange={v => { fx(i, { name: v.target.value, turns: lasts(v.target.value) }); saidOf(v.target.value, at.action === undefined); }}>
                  {known.map(k => <option key={k.name} value={k.name}>{k.name}</option>)}
                </select>
                <input className="session-input-text target-roll-turns" maxLength={12} aria-label={tr("chat.turns")} placeholder={tr("chat.turns")} title={tr("effects.duration")}
                       value={e.turns} onChange={v => fx(i, { turns: v.target.value })} />
                {(mayCrit || e.crit) && <label className="gp-check target-roll-check" title={tr("chat.onCrit.hint")}><input type="checkbox" checked={!!e.crit} onChange={v => fx(i, { crit: v.target.checked })} /> {tr("chat.onCrit")}</label>}
                <button type="button" className="grey-button" aria-label={tr("chat.removeEffect")} onClick={() => setEffects(all => all.filter((_, j) => j !== i))}>×</button>
                {e.with && <small className="target-roll-formula">+ {e.with.join(", ")}</small>}
                {wordsOf(e.name).map(p => (
                  <input key={p.name} className="session-input-text target-roll-words" maxLength={60} aria-label={p.name} placeholder={p.name} title={tr("chat.effectWords")}
                         value={wordOf(p.name, e.name)} onChange={v => setSaid(s => ({ ...s, [varKey(p.name)]: v.target.value }))} />
                ))}
                {refs(e.name).length > 0 && (() => {
                  const lacks = [...new Set(refs(e.name).filter(n => valueOf(n) === undefined && byDefault(n, e.name) === undefined))];
                  return <small className={lacks.length ? "target-roll-formula lacks" : "target-roll-formula"} title={lacks.length ? tr("chat.formulaLacks", { names: lacks.join(", ") }) : undefined}>
                    {formulasText(made(e.name), varsOf([e.name]))}</small>;
                })()}
              </div>
            ))}
            {big && critPuts.map(e => (
              <div key={e.name} className="target-roll-row target-roll-line">
                <span>{tr("chat.onCrit.did", { what: e.name + (e.turns ? ` (${e.turns === "fight" ? tr("effects.untilFight") : e.turns === "scene" ? tr("effects.untilScene") : e.turns})` : "") })}</span>
                <button type="button" className="grey-button" aria-label={`${tr("chat.removeEffect")}: ${e.name}`} title={tr("chat.removeEffect")} onClick={() => setFxOff(all => [...all, fxKey({ name: e.name, type: "crit" })])}>×</button>
              </div>
            ))}
            {big && effects.length < 5 && <button type="button" className="grey-button" onClick={() => { setEffects(all => [...all, { name: known[0]!.name, turns: lasts(known[0]!.name) }]); saidOf(known[0]!.name, at.action === undefined); }}>+ {tr("chat.effect")}</button>}
            {(big || alone || !!at.setup?.remove?.length) && (
              <label className="target-roll-field" title={tr("chat.removes.hint")}>{tr("chat.removes")}
                <input className="session-input-text" list="target-roll-removes" maxLength={300} value={ends} onChange={e => setEnds(e.target.value)} />
                <datalist id="target-roll-removes">{[...new Set(known.flatMap(k => [k.name, ...(k.tags ?? [])]))].map(x => <option key={x} value={x} />)}</datalist>
              </label>
            )}
          </div>
        )}
        </>)}
        {!big && way !== "save" && (() => {
          // what compact hides: "+n" each, a tap shows everything
          const fxHidden = (alone ? Math.max(0, effects.length - 1) : effects.length) + critPuts.length;
          const chips = ([[noDamage || alone ? 0 : more.length, "chat.damage"], [mayEffect ? fxHidden : 0, "chat.effect"], [roller ? costs.length + cells.length : 0, "chat.cost"]] as const).filter(([n]) => n > 0);
          return chips.length > 0 && (
            <button type="button" className="target-roll-more" title={tr("chat.hiddenMore")} onClick={() => setBig(true)}>
              {chips.map(([n, key]) => <span key={key}>+{n} {tr(key)}</span>)}
            </button>
          );
        })()}
        {costsTurn && big && (
          <label className="target-roll-field">{tr("chat.turnCost")}
            <select className="select-dropdown" aria-label={tr("chat.turnCost")} value={turnCost} onChange={e => setTurnCost(e.target.value)}>
              {offered.map(c => <option key={c} value={c}>{costName(plan, c)}</option>)}
            </select>
          </label>
        )}
        {big && roller && (resources.length > 0 || cells.length > 0) && (
          <div className="target-roll-effects">
            {costs.length + cells.length > 0 && <span className="target-roll-caption">{tr("chat.spends")}</span>}
            {costs.map((c, i) => resources.some(r => r.id === c.res) && (
              <div key={i} className="target-roll-row target-roll-line">
                <input className="session-input-text target-roll-turns" type="number" min={0} max={999} aria-label={tr("chat.spendAmount")} value={c.n || ""} placeholder="0"
                       onChange={e => cost(i, { n: Math.min(999, Math.max(0, Math.floor(Number(e.target.value) || 0))) })} />
                <select className="select-dropdown" aria-label={tr("chat.spendResource")} value={c.res} onChange={e => cost(i, { res: Number(e.target.value) })}>
                  {resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                {lasting && (
                  <select className="select-dropdown" aria-label={tr("chat.costWhen")} value={c.each ? "each" : "once"} onChange={e => cost(i, { each: e.target.value === "each" })}>
                    <option value="once">{tr("chat.costOnce")}</option>
                    <option value="each">{tr("chat.costEachTurn")}</option>
                  </select>
                )}
                <button type="button" className="grey-button" aria-label={tr("chat.removeCost")} onClick={() => setCosts(all => all.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            {cells.map((c, i) => (
              <div key={`cell${i}`} className="target-roll-row target-roll-line">
                <input className="session-input-text target-roll-turns" type="number" min={0} max={999} aria-label={tr("chat.spendAmount")} value={c.n || ""} placeholder="0"
                       onChange={e => setCells(cells.map((x, j) => (j === i ? { ...x, n: Math.min(999, Math.max(0, Number(e.target.value) || 0)) } : x)))} />
                <span className={c.had < c.n ? "target-roll-cell warn" : "target-roll-cell"}>{c.name} <small>({c.key ? tr("chat.spendHas", { n: c.had }) : tr("chat.spendNotThere")})</small></span>
                <button type="button" className="grey-button" aria-label={tr("chat.removeCost")} onClick={() => setCells(cells.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            {resources.length > 0 && costs.length < MAX_COSTS && (
              <button type="button" className="grey-button" onClick={() => setCosts(all => [...all, { n: 0, res: resources[0]!.id, each: false }])}>+ {tr("chat.cost")}</button>
            )}
          </div>
        )}
        {big && roller && lasting && holds.length > 0 && (
          <div className="target-roll-row target-roll-picks">
            <label className="target-roll-field" title={tr("gm.actions.hold.hint")}>{tr("gm.actions.hold")}
              <select className="select-dropdown" aria-label={tr("gm.actions.hold")} value={hold} onChange={e => setHold(e.target.value)}>
                <option value="">{tr("chat.pickNone")}</option>
                {holds.map(h => <option key={h.name} value={h.name}>{h.name}</option>)}
              </select>
            </label>
          </div>
        )}
        {way !== "save" && pinned.length > 0 && (
          <div className="target-roll-row target-roll-picks">
            {pinned.map(l => {
              const own = Object.keys(picks).find(k => k.toLowerCase() === l.name.toLowerCase()) ?? l.name;
              return (
                <label key={l.name} className="target-roll-field">{l.name}
                  <select className="select-dropdown" aria-label={l.name} value={picks[own] ?? ""} onChange={e => pick(own, e.target.value)}>
                    <option value="">{tr("chat.pickNone")}</option>
                    {l.options.map(o => <option key={o.name} value={o.name}>{o.name}</option>)}
                  </select>
                </label>
              );
            })}
          </div>
        )}
      </div>
      {way !== "save" && (
        <div className="target-roll-col target-roll-aim">
          <div className="target-roll-row">
            <img src={targetIcon} alt="" className="target-roll-icon" />
            <span>{tr("chat.targetsPicked", { n: shown.length })}</span>
            <IconButton icon={areasIcon} title={area ? tr("chat.anyTarget") : tr("chat.targetsInArea")} aria-pressed={!!area || (choosing && drawing)}
                        className={area || (choosing && drawing) ? "icon-button on" : "icon-button"} onClick={drawArea} />
            {before && <button type="button" className="grey-button btn-compact" title={tr("chat.sameAreaHint")} onClick={sameArea}>{tr("chat.sameArea")}</button>}
            {(big || choosing || !!area || keepArea) && <span className="target-roll-checks">
              <label className="gp-check target-roll-check"><input type="checkbox" checked={keepArea} disabled={followMe} onChange={e => keep(e.target.checked)} /> {tr("chat.keepArea")}</label>
              <label className="gp-check target-roll-check" title={tr("chat.followMeHint")}><input type="checkbox" checked={followMe} onChange={e => follow(e.target.checked)} /> {tr("chat.followMe")}</label>
              {keepArea && <label className="gp-check target-roll-check" title={tr("chat.onlyInsideHint")}><input type="checkbox" checked={onlyInside} onChange={e => setOnlyInside(e.target.checked)} /> {tr("chat.onlyInside")}</label>}
              {keepArea && <label className="gp-check target-roll-check" title={tr("chat.anyoneEntersHint")}><input type="checkbox" checked={anyone} onChange={e => setAnyone(e.target.checked)} /> {tr("chat.anyoneEnters")}</label>}
            </span>}
          </div>
          {choosing && drawing && !area && <AreaShapes />}
          {big && !asksSave && !!at.resist?.save && shown.length > 0 && (
            <p className="target-roll-caption target-roll-byhand">{tr("chat.targetSave")}: <strong>{at.resist.save} {at.resist.dc}</strong></p>
          )}
          {big && shown.length > 0 && (
            <ul className="target-roll-list">
              {shown.map(id => (
                <li key={id} className="target-chip-row">
                  <button type="button" className="target-chip" title={tr("chat.dropTarget")} onClick={() => toggleTarget(id)}>{tokens[id]!.name || "Token"} ×</button>
                  <select className="select-dropdown target-factor" aria-label={tr("chat.factor")} value={factors[id] ?? 1} onChange={e => setFactors(f => ({ ...f, [id]: Number(e.target.value) }))}>
                    {FACTORS.map(f => <option key={f} value={f}>×{f === 0.5 ? "½" : f}</option>)}
                  </select>
                  <label className="gp-check"><input type="checkbox" checked={saved.includes(id)}
                         onChange={e => setSaved(s => (e.target.checked ? [...s, id] : s.filter(x => x !== id)))} /> {tr("chat.saved")}</label>
                </li>
              ))}
            </ul>
          )}
          {big && usable.length > 0 && !noDamage && !alone && (
            <label className="target-roll-field">{tr(way === "hurt" ? "chat.damages" : "chat.heals")}
              <select className="select-dropdown" aria-label={tr(way === "hurt" ? "chat.damages" : "chat.heals")} value={hit ?? ""} onChange={e => setHit(Number(e.target.value))}>
                {usable.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      </div>
      <p className="chat-status" role="status" data-kind={notice?.kind}>{notice?.text}</p>
      <div className="chat-actions target-roll-actions">
        <button type="button" className="grey-button" onClick={close}>{tr("common.cancel")}</button>
        {way === "save" ? (
          <button type="button" className="gold-button" disabled={busy || !test.trim()} onClick={() => void run(false)}>{tr("chat.roll")}</button>
        ) : (<>
          {!alone && <button type="button" className="grey-button" disabled={busy || !filled} onClick={() => void run(false)}>{tr("chat.rollWithoutTargets")}</button>}
          <button type="button" className="gold-button" disabled={busy || (alone ? !effects.length && !removes.length : !filled && !noDamage) || (!shown.length && !(keepArea && anyone && drawnArea)) || !picked.length}
                  onClick={() => void run(true)}>{tr(alone && !effects.length ? "chat.removeEffects" : alone ? "chat.putEffects" : "chat.roll")}</button>
        </>)}
      </div>
    </div>
  );
}
