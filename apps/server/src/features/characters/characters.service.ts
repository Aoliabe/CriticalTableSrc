// characters.service.ts — characters live with their user (Level 1: a name, a picture, sheet files).
// Who may open a sheet at a table: its owner; the session's owner, admins and master; and everyone at the
// table when the owner switched "visible to everyone" on.
import { BESTIARY, LIMITS, MARKS, MAX_BESTIARIES, SHEET_MODEL, SHEET_SHADOW, SHEET_VALUES, cleanCrop, cleanFileLink, cleanMark, cleanMonsterId, cleanSheetChange, bestiariesOf, isManager, isModelSheet, personKey, runsTable, sees, seesEverySheet, type CellSpend, type CellSpent, type Character, type CharacterAudit, type CharacterSystem, type Identity, type Marks, type Role, type SheetCharacter, type SheetConverter, type SheetShadow, type SheetValue, type SheetValues, type System, type TableCharacters, type Token } from "@criticaltable/shared";
import { idOf, nameLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { Live } from "../../core/live";
import { createPaces } from "../../core/pace";
import type { CharacterChanges, CharacterRepository, CharacterRow, SheetFile } from "./characters.repository";

/** What characters need from the rest of the server. */
export type CharacterNeeds = {
  repo: CharacterRepository;
  library: { find(assetId: number): Promise<{ id: number; owner: number; type: string; provider: string; link: string } | null>;
    /** of these, those anyone may open on the bestiary shelf */
    onShelf(ids: number[], kind: "bestiary"): Promise<Set<number>> };
  /** a kept file's bytes; null when there's no such file, or it's over `max` */
  read(file: StoredFile, max: number): Promise<{ bytes: Uint8Array } | null>;
  access: { roleOf(sessionId: string, who: Identity): Promise<Role | null> };
  live: Pick<Live, "toTable">;
  scenes: {
    tokensOf(sessionId: string): Promise<Token[]>;
    /** on all maps */
    allTokensOf(sessionId: string): Promise<Token[]>;
    /** the tables where a token stands for each of these characters */
    tablesWith(characterIds: number[]): Promise<Map<number, Character["sessions"]>>;
    /** those of them with a token on any map right now, saved yet or not */
    standing(characterIds: number[]): Promise<Set<number>>;
    /** the table's rules (its model sheet) */
    system(sessionId: string): Promise<System>;
  };
};

/** A bestiary kept on the web, as a file to fetch. */
const onTheWeb = (owner: number, link: string): StoredFile => ({ owner, provider: "link", link });
const UNSHARED = "This bestiary is no longer shared";
/** How often one account may: 30 goblins at once is nothing, a page gone mad is stopped. */
const PACE = { ms: 60_000, characters: 200, writes: 300 };
const PICTURES = ["image", "video"], SHEETS = ["pdf", "json", "image"];

export function createCharacterService({ repo, library, read, access, live, scenes }: CharacterNeeds) {
  const making = createPaces(PACE.characters, PACE.ms), writing = createPaces(PACE.writes, PACE.ms);
  /** How much each account's sheets took when last counted, and what was written since. */
  const taken = new Map<number, { at: number; bytes: number }>();
  /** Refuses what would take `owner`'s sheets over what an account may keep here; every write passes here, whichever way it comes in. */
  async function makeRoom(owner: number, text: unknown) {
    writing(owner);
    const extra = Buffer.byteLength(typeof text === "string" ? text : JSON.stringify(text)), now = Date.now(), had = taken.get(owner);
    if (taken.size > 500) for (const [k, v] of taken) if (now - v.at > PACE.ms) taken.delete(k);
    const known = had && now - had.at < PACE.ms && had.bytes + extra <= LIMITS.accountSheets ? had : { at: now, bytes: await repo.bytesOf(owner) };
    if (known.bytes + extra > LIMITS.accountSheets) throw invalid(`Your characters' sheets are full: up to ${LIMITS.accountSheets / 1024 / 1024} MB for each account`);
    known.bytes += extra;
    taken.set(owner, known);
  }

  /** Characters with everything their owner sees. */
  async function complete(rows: CharacterRow[]): Promise<Character[]> {
    const ids = rows.map(c => c.id);
    const [files, tables] = await Promise.all([repo.files(ids), scenes.tablesWith(ids)]);
    return rows.map(({ owner: _, ...c }) => ({ ...c, files: files.get(c.id) ?? [], sessions: tables.get(c.id) ?? [] }));
  }
  const whole = async (id: number) => {
    const row = await repo.find(id);
    if (!row) throw notFound("Character not found");
    return (await complete([row]))[0]!;
  };

  /** `userId`'s own character; anyone else's doesn't exist for them. */
  async function mine(userId: number, characterId: unknown): Promise<CharacterRow> {
    const id = idOf(characterId);
    const c = id ? await repo.find(id) : null;
    if (!c || c.owner !== userId) throw notFound("Character not found");
    return c;
  }

  /** An item of `userId`'s own library, of one of these kinds, or null. A character's copied sheet isn't one. */
  async function ownItem(userId: number, assetId: unknown, types: string[]): Promise<number | null> {
    const id = idOf(assetId);
    const a = id ? await library.find(id) : null;
    return a && a.owner === userId && a.provider !== "copy" && types.includes(a.type) ? a.id : null;
  }

  /**
   * The model sheet of a table `userId` is at (shared/system.ts), or a bestiary of one they run, when that's the file asked for:
   * a file of the library of someone who runs the table (so no one can name another person's private file as a model to get it),
   * or, a bestiary, of anyone who shares it on the shelf.
   */
  async function tableModel(userId: number, sessionId: unknown, assetId: unknown): Promise<number | null> {
    const id = idOf(assetId), session = textOf(sessionId);
    const role = id && session ? await access.roleOf(session, { userId }) : null;
    if (!id || !role) return null;
    const system = await scenes.system(session);
    const bestiary = runsTable(role) && bestiariesOf(system).some(b => "asset" in b && b.asset === id);
    if (!isModelSheet(system, id) && !bestiary) return null;
    const a = await library.find(id);
    if (!a || a.provider === "copy" || (a.type !== "pdf" && a.type !== "json")) return null;
    return runsTable(await access.roleOf(session, { userId: a.owner })) || (bestiary && await onShelf(id)) ? a.id : null;
  }
  const onShelf = async (asset: number) => (await library.onShelf([asset], "bestiary")).has(asset);

  /**
   * Where one of the character's files is. A monster of someone else's bestiary opens while they share it on the shelf, or run a
   * table the character is at (`sessionId`, or any where a token of it was saved).
   */
  async function sheetFileOf(c: { id: number; owner: number }, assetId: unknown, sessionId?: string): Promise<SheetFile> {
    const asset = idOf(assetId), file = asset ? await repo.storedFile(c.id, asset) : null;
    if (!asset || !file) throw notFound("That file isn't part of this sheet");
    if (!file.part || file.owner === c.owner || await onShelf(asset)) return file;
    for (const table of new Set([...(sessionId ? [sessionId] : []), ...await tablesOf(c.id)]))
      if (runsTable(await access.roleOf(table, { userId: file.owner }))) return file;
    throw notFound(UNSHARED);
  }

  /** The game a character is of: a system file of their library, or a table they're at; null: none. */
  async function systemOf(userId: number, raw: unknown): Promise<CharacterSystem | null> {
    const v = (raw && typeof raw === "object" ? raw : null) as { asset?: unknown; session?: unknown } | null;
    if (!v) return null;
    if (v.session !== undefined) {
      const session = textOf(v.session);
      if (!session || !(await access.roleOf(session, { userId }))) throw forbidden("You're not at this table");
      return { session, title: "" };
    }
    const asset = await ownItem(userId, v.asset, ["json"]);
    if (!asset) throw invalid("Pick a system from your library");
    return { asset, title: "" };
  }
  const roomForFile = async (id: number) => {
    if ((await repo.files([id])).get(id)!.length >= LIMITS.characterFiles) throw invalid(`Up to ${LIMITS.characterFiles} files per character`);
  };
  /** A sheet's text as it's kept in a character. */
  function sheetText(raw: unknown): string {
    const v = raw as { format?: unknown; sections?: unknown } | null;
    if (!v || typeof v !== "object" || v.format !== "criticaltable-sheet" || !Array.isArray(v.sections)) throw invalid("That isn't a sheet");
    const text = JSON.stringify(v);
    if (Buffer.byteLength(text) > LIMITS.copiedSheet) throw invalid(`That sheet is too big: up to ${LIMITS.copiedSheet / 1000} KB`);
    return text;
  }

  const cleanName = (v: unknown) => {
    const name = nameLine(v, LIMITS.characterName);
    if (!name) throw invalid("Give the character a name");
    return name;
  };

  /** Whether `who` may see the sheet of a character on this table, and what they are to it. */
  async function sheetAccess(sessionId: string, who: Identity, characterId: unknown) {
    const id = idOf(characterId);
    if (!id) throw invalid("Bad character");
    const role = await access.roleOf(sessionId, who);
    if (!role) throw forbidden("You're not at this table");
    const c = await repo.find(id);
    if (!c) throw notFound("This character no longer exists");

    const standing = (await (seesEverySheet(role) ? scenes.allTokensOf(sessionId) : scenes.tokensOf(sessionId))).filter(t => t.character === id && sees(role, t));
    const isMine = !!who.userId && who.userId === c.owner;
    if (!standing.length && !isMine) throw notFound("This character isn't on this table");
    // the table's own choice (set by its owner/admin/master) wins over the character owner's default
    const tableShared = standing.some(t => t.sheetShared === true) ? true
      : standing.some(t => t.sheetShared === false) ? false : null;
    const manager = seesEverySheet(role), controls = standing.some(t => t.owner === personKey(who));
    if (!isMine && !manager && !controls && !(tableShared ?? c.publicSheet))
      throw forbidden("This sheet is private: only its owner and the table's master can open it.");
    return { character: c, mine: isMine, manager, controls, tableShared };
  }

  /** A PDF or JSON sheet of this character's (a JSON sheet's values are the changes made to it: shared/sheet/jsonEdits.ts). */
  async function sheetAsset(characterId: number, assetId: unknown): Promise<number> {
    const asset = idOf(assetId);
    if (!asset || !(await repo.files([characterId])).get(characterId)!.some(f => f.id === asset && (f.type === "pdf" || f.type === "json")))
      throw notFound("That file isn't part of this sheet");
    return asset;
  }

  /** Writes `data.values` over what's typed in one of the character's PDFs, and tells the tables where it stands. */
  async function writeValues(owner: number, characterId: number, assetId: unknown, data: Record<string, unknown>, tables: string[]): Promise<SheetValues> {
    const asset = await sheetAsset(characterId, assetId), change = cleanChange(data);
    const before = await repo.sheetValues(characterId, asset), next = applied(before, change);
    const versions = (await repo.controlledOf(tables)).length > 0;
    if (grows(change)) await makeRoom(owner, versions ? [change, next] : change);
    await repo.changeSheetValues(characterId, asset, change);
    if (versions) await keepVersion(characterId, asset, before, next);
    tellTables(characterId, asset, tables);
    return repo.sheetValues(characterId, asset);
  }
  /** A sheet's cells changed by the game itself (ammo spent by a roll): in the version the table uses, when it controls changes. */
  async function gameValues(sessionId: string, character: number, asset: number, work: (values: SheetValues) => Record<string, SheetValue | null>): Promise<void> {
    const version = (await repo.controlled(sessionId)) ? await tableVersion(sessionId, character, asset) ?? await repo.addVersion(character, asset, await repo.sheetValues(character, asset), false) : null;
    const before = version ? (await repo.version(version))!.values : await repo.sheetValues(character, asset), change = work(before);
    if (!Object.keys(change).length) return;
    const next = applied(before, change);
    if (version) {
      await repo.changeVersion(version, change);
      return tellTables(character, asset, [sessionId]);
    }
    const tables = [...new Set([sessionId, ...await tablesOf(character)])];
    await repo.changeSheetValues(character, asset, change);
    if ((await repo.controlledOf(tables)).length) await keepVersion(character, asset, before, next);
    tellTables(character, asset, tables);
  }
  /** What a cell holds: what's typed in it, else what its sheet shows (`had`); null for a formula or words. */
  const cellNumber = (v: SheetValue | undefined, had: number): number | null => {
    if (v === undefined || (typeof v === "string" && !v.trim())) return had;
    const n = typeof v === "string" ? Number(v.trim().replace(",", ".")) : NaN;
    return Number.isFinite(n) ? n : null;
  };
  const rounded = (n: number) => String(Math.round(n * 100) / 100);
  /** One sheet at a time: two shots at once take two arrows. */
  const spending = new Map<number, Promise<unknown>>();
  function oneByOne<T>(character: number, work: () => Promise<T>): Promise<T> {
    const next = (spending.get(character) ?? Promise.resolve()).catch(() => {}).then(work);
    spending.set(character, next);
    void next.catch(() => {}).then(() => { if (spending.get(character) === next) spending.delete(character); });
    return next;
  }
  /** Emptying fields is let through, however full it is. */
  const grows = (change: Record<string, SheetValue | null>) => Object.values(change).some(v => v !== null);
  const cleanChange = (data: Record<string, unknown>) => {
    const change = cleanSheetChange(data.values);
    if (!change) throw invalid("Bad request");
    return change;
  };
  const applied = (was: SheetValues, change: Record<string, SheetValue | null>): SheetValues => {
    const next: SheetValues = { ...was };
    for (const [k, v] of Object.entries(change)) if (v === null) delete next[k]; else next[k] = v;
    if (Object.keys(next).length > SHEET_VALUES.fields || JSON.stringify(next).length > SHEET_VALUES.size) throw invalid("That's a lot written on one sheet");
    return next;
  };
  /**
   * A table controls sheet changes: what the owner writes never changes a version a table may use. The sheet as it was becomes
   * the first version; the change goes to the newest one while it's a draft (no table picked it), or starts a new draft.
   */
  async function keepVersion(characterId: number, asset: number, before: SheetValues, next: SheetValues) {
    const all = await repo.versions(characterId, asset);
    if (!all.length) await repo.addVersion(characterId, asset, before, false);
    const last = all[all.length - 1];
    if (last?.draft) await repo.setVersion(last.id, next);
    else await repo.addVersion(characterId, asset, next, true);
  }
  /** The tables that control sheet changes where a token stands for this character. */
  const controllingTables = async (characterId: number) => repo.controlledOf(await tablesOf(characterId));
  /** The version of a file's typed values a controlled table shows: the one it picked, or else the first one. */
  async function tableVersion(sessionId: string, characterId: number, asset: number): Promise<number | null> {
    const choice = await repo.choice(sessionId, characterId);
    if (choice?.asset === asset && choice.version) return choice.version;
    return (await repo.versions(characterId, asset))[0]?.id ?? null;
  }
  /** Someone who runs this table (owner, admin, master); `manages`: owner or admin. */
  async function runs(sessionId: string, userId: number) {
    const role = await access.roleOf(sessionId, { userId });
    if (!runsTable(role)) throw forbidden("Only the table's owner, admins and master can do that");
    return { manages: isManager(role) };
  }
  /** A character with a token on this table (any map), with its owner. */
  async function onTable(sessionId: string, characterId: unknown) {
    const id = idOf(characterId);
    if (!id || !(await scenes.allTokensOf(sessionId)).some(t => t.character === id)) throw notFound("This character isn't on this table");
    const row = await repo.find(id);
    if (!row) throw notFound("This character no longer exists");
    return { ...(await complete([row]))[0]!, owner: row.owner };
  }
  const tellTables = (character: number, asset: number, tables: string[]) => {
    for (const t of tables) live.toTable(t).emit("sheet:values", { character, asset });
  };
  /** Every table where a token stands for it. */
  const tablesOf = async (characterId: number) => ((await scenes.tablesWith([characterId])).get(characterId) ?? []).map(s => s.id);

  const modelOf = (raw: unknown) => {
    const model = textOf(raw);
    if (!SHEET_MODEL.test(model)) throw invalid("Bad sheet");
    return model;
  };

  return {
    async list(userId: number) { return complete(await repo.ofUser(userId)); },

    async create(userId: number, data: Record<string, unknown>): Promise<Character> {
      const name = cleanName(data.name);
      making(userId);
      const forToken = data.forToken === true, most = forToken ? LIMITS.tokenCharacters : LIMITS.characters;
      if (await repo.count(userId, forToken) >= most) throw invalid(forToken ? `Your monsters can have up to ${most} sheets` : `You can keep up to ${most} characters`);
      const portrait = data.portrait ? await ownItem(userId, data.portrait, PICTURES) : null;
      return whole(await repo.create(userId, { name, portrait, publicSheet: !!data.publicSheet, forToken, system: await systemOf(userId, data.system) }));
    },

    async update(userId: number, characterId: unknown, data: Record<string, unknown>): Promise<Character> {
      const { id } = await mine(userId, characterId);
      const changes: CharacterChanges = {};
      if ("name" in data) changes.name = cleanName(data.name);
      if ("portrait" in data) {
        changes.portrait = data.portrait === null ? null : await ownItem(userId, data.portrait, PICTURES);
        if (data.portrait !== null && !changes.portrait) throw invalid("Pick an image from your library");
        changes.portraitCrop = cleanCrop({});                 // a new picture starts unframed
      }
      if (data.portraitCrop && typeof data.portraitCrop === "object") changes.portraitCrop = cleanCrop(data.portraitCrop);
      if ("publicSheet" in data) changes.publicSheet = !!data.publicSheet;
      if ("system" in data) changes.system = await systemOf(userId, data.system);
      await repo.update(id, changes);
      if (typeof data.favorite === "boolean") await repo.setFavorite(id, data.favorite);
      return whole(id);
    },

    /** Someone came to a table, or left it: their characters standing there were played. */
    async played(userId: number, sessionId: string) {
      await repo.played(userId, [...new Set((await scenes.allTokensOf(sessionId)).map(t => t.character).filter((c): c is number => typeof c === "number"))]);
    },

    async remove(userId: number, characterId: unknown) {
      const { id } = await mine(userId, characterId);
      await repo.removeCopies([id]);
      await repo.remove(id);
      taken.delete(userId);
    },

    /**
     * A blank sheet of its own for the character, copied into it: `sheet`, from a system file its owner opened, or the one the
     * table `session` they're at gives characters (a PDF is attached as any file).
     */
    async copySheet(userId: number, characterId: unknown, data: Record<string, unknown>): Promise<Character> {
      const { id } = await mine(userId, characterId);
      await roomForFile(id);
      let raw = data.sheet, title = data.title;
      if (data.session !== undefined) {
        const session = textOf(data.session), role = session ? await access.roleOf(session, { userId }) : null;
        if (!role) throw forbidden("You're not at this table");
        const model = (await scenes.system(session)).models.pc, asset = model && await tableModel(userId, session, model.asset), file = asset ? await library.find(asset) : null;
        if (!model || !file) throw notFound("This table has no sheet for characters");
        if (file.type === "pdf") { await repo.attach(id, file.id); return whole(id); }
        const got = await read(file, LIMITS.copiedSheet);
        try { raw = got && JSON.parse(Buffer.from(got.bytes).toString("utf8").replace(/^\uFEFF/, "")); } catch { raw = null; }
        title = model.title;
      }
      const text = sheetText(raw);
      await makeRoom(userId, text);
      await repo.attachCopy(id, userId, nameLine(title, 100) || "Sheet", text);
      return whole(id);
    },

    /**
     * Tokens standing for these characters left a table: those made for tokens go, once no token anywhere stands for them. `null`:
     * all of them, as the server starts (a page closed halfway, an older failure). Never fails what the tokens left for.
     */
    async tidy(ids: (number | null | undefined)[] | null) {
      try {
        const made = ids ? await repo.madeForTokens([...new Set(ids.filter((id): id is number => !!id))]) : await repo.oldForTokens();
        if (!made.length) return;
        const standing = await scenes.standing(made), free = made.filter(id => !standing.has(id));
        if (free.length) { await repo.removeCopies(free); await repo.removeForTokens(free); }
      } catch (err) { console.error("Tokens' characters:", err); }
    },
    /** One made for a token becomes its owner's like any other. */
    keep: (id: number) => repo.keep(id),

    /**
     * Adds a file to the sheet: one of `userId`'s own, or the model sheet or bestiary of the table `sessionId` (when given)
     * they're at. `part`: which monster of it, by name, when it's a bestiary; `partId`: its id there, if it has one.
     */
    async attach(userId: number, characterId: unknown, assetId: unknown, sessionId?: unknown, part?: unknown, partId?: unknown): Promise<Character> {
      const { id } = await mine(userId, characterId);
      await roomForFile(id);
      const asset = await ownItem(userId, assetId, SHEETS) ?? await tableModel(userId, sessionId, assetId);
      if (!asset) throw invalid(part ? UNSHARED : "Pick a PDF or an image from your library");
      await repo.attach(id, asset, nameLine(part, BESTIARY.name) || null, cleanMonsterId(partId) ?? null);
      return whole(id);
    },

    /**
     * Takes a file off the character. A table that controls sheet changes keeps its files, unless the owner also runs it (owner,
     * admin or master): then the tables they run that had picked the file go back to showing all of them.
     */
    async detach(userId: number, characterId: unknown, assetId: unknown): Promise<Character> {
      const { id } = await mine(userId, characterId);
      const asset = idOf(assetId);
      if (!asset) return whole(id);
      const ran = async (tables: string[]) => {
        const roles = await Promise.all(tables.map(t => access.roleOf(t, { userId })));
        return tables.filter((_, i) => runsTable(roles[i]!));
      };
      const controlling = await controllingTables(id);
      if ((await ran(controlling)).length < controlling.length) throw forbidden("A table controls this character's sheet changes: its files stay, add a new sheet instead");
      const choosing = await repo.choosing(id, asset), runBy = await ran(choosing);
      if (runBy.length < choosing.length) throw forbidden("A table uses this file as the character's sheet: its master has to pick another first");
      await repo.unchoose(runBy, id);
      await repo.removeCopies([id], asset);
      await repo.detach(id, asset);
      return whole(id);
    },

    // ---------------------------------------------------------------- bestiaries (shared/bestiary.ts)
    /** One of a library (a master's, or on the shelf) that a table uses, for whoever runs the table. */
    async tableBestiary(userId: number, rawSession: unknown, rawAsset: unknown): Promise<StoredFile> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const asset = await tableModel(userId, sessionId, rawAsset), file = asset ? await library.find(asset) : null;
      if (!file) throw notFound(UNSHARED);
      return { owner: file.owner, provider: file.provider, link: file.link };
    },
    /**
     * How these library files stand as bestiaries: `shelf`, anyone may open it; `open`, it can be used, in a system file or, with a
     * table given (whoever asks runs it), there; `mine`, it's in the asker's library.
     */
    async bestiaryStates(userId: number, rawAssets: unknown, rawSession: unknown): Promise<{ asset: number; shelf: boolean; open: boolean; mine: boolean }[]> {
      const ids = [...new Set(textOf(rawAssets).split(",").map(idOf).filter((id): id is number => !!id))].slice(0, 2 * MAX_BESTIARIES), session = textOf(rawSession);
      if (session) await runs(session, userId);
      const shelf = await library.onShelf(ids, "bestiary");
      return Promise.all(ids.map(async asset => {
        const a = await library.find(asset), here = !!a && !!session && runsTable(await access.roleOf(session, { userId: a.owner }));
        return { asset, shelf: shelf.has(asset), open: shelf.has(asset) || here, mine: a?.owner === userId };
      }));
    },
    /** One on the web. */
    linkedBestiary(userId: number, raw: unknown): StoredFile {
      const link = cleanFileLink(raw);
      if (!link) throw invalid("That isn't a link");
      return onTheWeb(userId, link);
    },

    // ---------------------------------------------------------------- the owner, in the profile
    /** One of your character's files, to open it. */
    async ownFile(userId: number, characterId: unknown, assetId: unknown): Promise<SheetFile> {
      return sheetFileOf(await mine(userId, characterId), assetId);
    },
    /** What's typed in one of your character's PDFs. */
    async ownValues(userId: number, characterId: unknown, assetId: unknown): Promise<SheetValues> {
      const { id } = await mine(userId, characterId);
      return repo.sheetValues(id, await sheetAsset(id, assetId));
    },
    async changeOwnValues(userId: number, characterId: unknown, assetId: unknown, data: Record<string, unknown>): Promise<SheetValues> {
      const { id } = await mine(userId, characterId);
      return writeValues(userId, id, assetId, data, await tablesOf(id));
    },
    /** One of your characters' files as a converter made it a sheet, the last time (null: never). */
    async shadow(userId: number, characterId: unknown, assetId: unknown): Promise<SheetShadow | null> {
      const { id } = await mine(userId, characterId);
      return repo.shadow(id, await sheetAsset(id, assetId));
    },
    async keepShadow(userId: number, characterId: unknown, assetId: unknown, data: Record<string, unknown>): Promise<void> {
      const { id } = await mine(userId, characterId), asset = await sheetAsset(id, assetId), { sheet } = data;
      if (typeof sheet !== "string" || sheet.length > SHEET_SHADOW.size) throw invalid("That isn't a sheet");
      let raw: any;
      try { raw = JSON.parse(sheet); } catch { throw invalid("That isn't a sheet"); }
      if (raw?.format !== "criticaltable-sheet") throw invalid("That isn't a sheet");
      await makeRoom(userId, sheet);
      await repo.keepShadow(id, asset, { sheet, by: nameLine(data.by, SHEET_SHADOW.by) });
    },
    /** The converters of a table you belong to, to read a file of yours with its rules. */
    async converters(userId: number, rawSession: unknown): Promise<SheetConverter[]> {
      const sessionId = textOf(rawSession);
      if (!(await access.roleOf(sessionId, { userId }))) throw forbidden("Not allowed");
      return (await scenes.system(sessionId)).converters;
    },
    /** Where one of your character's PDFs is kept, to write over it; and how many other characters of yours use it. */
    async cloudFile(userId: number, characterId: unknown, assetId: unknown): Promise<{ provider: string; link: string; others: number; controlled: boolean }> {
      const { id } = await mine(userId, characterId);
      const asset = await sheetAsset(id, assetId), file = await repo.storedFile(id, asset);
      if (!file || file.owner !== userId) throw notFound("That file isn't part of this sheet");
      return { provider: file.provider, link: file.link, others: (await repo.charactersWith(asset)).filter(c => c !== id).length,
               controlled: (await controllingTables(id)).length > 0 };
    },
    /** The PDF was written over with what's typed in it: nothing typed is left over it. */
    async replaced(userId: number, characterId: unknown, assetId: unknown): Promise<void> {
      const { id } = await mine(userId, characterId);
      const asset = await sheetAsset(id, assetId);
      if ((await controllingTables(id)).length) throw forbidden("A table controls this character's sheet changes: save it as a new sheet");
      await repo.clearSheetValues(id, asset);
      tellTables(id, asset, await tablesOf(id));
    },

    /** True for one of `userId`'s own characters. */
    async isOwn(userId: number | undefined, characterId: unknown) {
      const id = typeof characterId === "number" ? idOf(characterId) : null;
      return !!userId && !!id && (await repo.find(id))?.owner === userId;
    },

    /**
     * A token's picture becomes its character's, framed the same, while the character has none: only a picture in the
     * character owner's own library. (A dropped picture reaches the library after the token, so a character made with it
     * started without one.)
     */
    async takePicture(characterId: unknown, lib: unknown, crop: unknown) {
      const id = typeof characterId === "number" ? idOf(characterId) : null;
      const c = id ? await repo.find(id) : null;
      if (!c || c.portrait) return;
      const portrait = await ownItem(c.owner, lib, PICTURES);
      if (portrait) await repo.update(c.id, { portrait, portraitCrop: cleanCrop(crop && typeof crop === "object" ? crop : {}) });
    },

    // ---------------------------------------------------------------- at a table
    async sheet(sessionId: string, who: Identity, characterId: unknown): Promise<SheetCharacter> {
      const { character, ...seen } = await sheetAccess(sessionId, who, characterId);
      const whole = (await complete([seen.mine ? character : { ...character, system: null, favorite: false, played: null }]))[0]!;
      if (!(await repo.controlled(sessionId))) return { ...whole, ...seen };
      const choice = await repo.choice(sessionId, character.id);
      const files = choice ? whole.files.filter(f => f.id === choice.asset) : whole.files;
      return { ...whole, files: files.length ? files : whole.files, ...seen, controlled: true };
    },

    /** Where to fetch one of the sheet's files from. */
    async sheetFile(sessionId: string, who: Identity, characterId: unknown, assetId: unknown): Promise<SheetFile> {
      if (!idOf(assetId)) throw invalid("Bad request");
      return sheetFileOf((await sheetAccess(sessionId, who, characterId)).character, assetId, sessionId);
    },

    /** What was said about the fields of that model: at this table, and by the character's owner (who has the last word). */
    async marks(sessionId: string, who: Identity, characterId: unknown, rawModel: unknown): Promise<Marks> {
      const { character } = await sheetAccess(sessionId, who, characterId), model = modelOf(rawModel);
      return { ...await repo.marks({ session: sessionId }, model), ...await repo.marks({ user: character.owner }, model) };
    },
    async mark(sessionId: string, who: Identity, characterId: unknown, rawModel: unknown, data: Record<string, unknown>): Promise<Marks> {
      const { character, mine, manager } = await sheetAccess(sessionId, who, characterId), model = modelOf(rawModel);
      if (!mine && !manager) throw forbidden("Only its owner and the table's master can correct a sheet");
      const of = mine ? { user: character.owner } : { session: sessionId }, marks = await repo.marks(of, model);
      const field = textOf(data.field), mark = data.mark === null ? null : cleanMark(data.mark);
      if (!field || field.length > MARKS.name || field === "__proto__" || (data.mark !== null && !mark)) throw invalid("Bad request");
      if (mark) marks[field] = mark; else delete marks[field];
      if (Object.keys(marks).length > MARKS.most) throw invalid("That's a lot of corrections on one sheet");
      await repo.saveMarks(of, model, marks);
      return { ...await repo.marks({ session: sessionId }, model), ...await repo.marks({ user: character.owner }, model) };
    },

    /** Of what an action takes from a sheet's cells, the names of those without enough. Whoever calls it checked the token. */
    async missingCells(sessionId: string, character: number, spends: CellSpend[]): Promise<string[]> {
      const out: string[] = [], left = new Map<string, number>();
      for (const s of spends) {
        const asset = await sheetAsset(character, s.file), version = (await repo.controlled(sessionId)) ? await tableVersion(sessionId, character, asset) : null;
        const values = version ? (await repo.version(version))!.values : await repo.sheetValues(character, asset), k = `${asset}|${s.key}`;
        const has = left.get(k) ?? (s.key ? cellNumber(values[s.key], s.had) ?? 0 : 0);
        if (has < s.n) out.push(s.name);
        left.set(k, has - s.n);
      }
      return out;
    },
    /** Takes them: never more than there is. What was taken, to give back. */
    spendCells: (sessionId: string, character: number, spends: CellSpend[]): Promise<CellSpent[]> => oneByOne(character, async () => {
      const out: CellSpent[] = [];
      for (const s of spends) {
        const asset = await sheetAsset(character, s.file);
        let took = 0, left = 0;
        if (s.key) await gameValues(sessionId, character, asset, values => {
          const has = values[`${s.key.split("|")[0]}|gone`] === true ? null : cellNumber(values[s.key], s.had);
          if (has === null) return {};
          took = Math.min(Math.max(0, has), s.n);
          left = Math.round((has - took) * 100) / 100;
          const l = s.leaves, lies = l && took ? cellNumber(values[l.key], l.had) : null;
          return { ...(took ? { [s.key]: rounded(left) } : {}), ...(l && lies !== null ? { ...(values[l.key] === undefined ? l.row : {}), [l.key]: rounded(lies + took) } : {}) };
        });
        out.push({ ...s, character, took, left });
      }
      return out;
    }),
    /** Gives back what was taken (`on` false), or takes it again. An entry made for what it left goes once there's none of it. */
    async carryCells(sessionId: string, spent: CellSpent[], on: boolean): Promise<CellSpent[]> {
      const out: CellSpent[] = [];
      for (const s of spent) {
        if (!s.took || !!s.back !== on) { out.push(s); continue; }
        const way = on ? -1 : 1;
        await oneByOne(s.character, async () => gameValues(sessionId, s.character, await sheetAsset(s.character, s.file), values => {
          const has = cellNumber(values[s.key], s.had), l = s.leaves, lies = l ? cellNumber(values[l.key], l.had) : null, now = Math.max(0, (lies ?? 0) - way * s.took);
          return { ...(has !== null ? { [s.key]: rounded(Math.max(0, has + way * s.took)) } : {}),
            ...(l && lies !== null ? (l.row && !now ? Object.fromEntries([...Object.keys(l.row), l.key].map(k => [k, null])) : { ...(values[l.key] === undefined ? l.row : {}), [l.key]: rounded(now) }) : {}) };
        })).then(() => { const { back: _b, ...rest } = s; out.push(on ? rest : { ...rest, back: true }); },
          // its sheet left the character since: the rest goes on
          err => { console.warn("[sheet] what a roll took:", (err as Error).message); out.push(s); });
      }
      return out;
    },

    /** What's typed in one of the sheet's files, over what the file says. */
    async sheetValues(sessionId: string, who: Identity, characterId: unknown, assetId: unknown): Promise<SheetValues> {
      const { character } = await sheetAccess(sessionId, who, characterId);
      const asset = await sheetAsset(character.id, assetId);
      const version = (await repo.controlled(sessionId)) ? await tableVersion(sessionId, character.id, asset) : null;
      return version ? (await repo.version(version))!.values : repo.sheetValues(character.id, asset);
    },
    /** Whoever may roll on it may write in it. */
    async changeSheetValues(sessionId: string, who: Identity, characterId: unknown, assetId: unknown, data: Record<string, unknown>): Promise<SheetValues> {
      const { character, mine, manager, controls } = await sheetAccess(sessionId, who, characterId);
      if (!mine && !manager && !controls) throw forbidden("Only its owner, whoever plays it and the table's master can write in this sheet");
      if (await repo.controlled(sessionId)) {
        if (!manager) throw forbidden("This table controls sheet changes: write in it from your profile, and the master picks the version to use");
        // the master writes in the version the table uses (the sheet as it is becomes one, if there's none yet)
        const asset = await sheetAsset(character.id, assetId), change = cleanChange(data);
        if (grows(change)) await makeRoom(character.owner, change);
        const version = await tableVersion(sessionId, character.id, asset)
          ?? await repo.addVersion(character.id, asset, await repo.sheetValues(character.id, asset), false);
        applied((await repo.version(version))!.values, change);
        await repo.changeVersion(version, change);
        tellTables(character.id, asset, [sessionId]);
        return (await repo.version(version))!.values;
      }
      return writeValues(character.owner, character.id, assetId, data, [...new Set([sessionId, ...await tablesOf(character.id)])]);
    },

    // ---------------------------------------------------------------- auditing a table's characters (owner, admins, master)
    /** The characters with a token on this table, and whether it controls sheet changes. */
    async tableCharacters(userId: number, rawSession: unknown): Promise<TableCharacters> {
      const sessionId = textOf(rawSession), { manages } = await runs(sessionId, userId);
      const ids = [...new Set((await scenes.allTokensOf(sessionId)).map(t => t.character).filter((c): c is number => typeof c === "number"))];
      const rows = (await Promise.all(ids.map(id => repo.find(id)))).filter((c): c is CharacterRow => !!c);
      const owners = new Map(rows.map(r => [r.id, r.owner]));
      const characters = (await complete(rows)).map(c => ({ ...c, system: null, owner: owners.get(c.id)! })).sort((a, b) => a.name.localeCompare(b.name));
      return { control: await repo.controlled(sessionId), manages, characters };
    },
    async setControl(userId: number, rawSession: unknown, on: unknown) {
      const sessionId = textOf(rawSession);
      if (!(await runs(sessionId, userId)).manages) throw forbidden("Only the table's owner and admins can change this");
      await repo.setControlled(sessionId, !!on);
    },
    async audit(userId: number, rawSession: unknown, characterId: unknown): Promise<CharacterAudit> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const character = await onTable(sessionId, characterId);
      return { character, versions: await repo.versions(character.id), choice: await repo.choice(sessionId, character.id) };
    },
    /** What's typed in one version; or, with no version, in the file now. */
    async auditValues(userId: number, rawSession: unknown, characterId: unknown, assetId: unknown, versionId: unknown): Promise<SheetValues> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const { id } = await onTable(sessionId, characterId), asset = await sheetAsset(id, assetId), v = idOf(versionId);
      if (!v) return repo.sheetValues(id, asset);
      const version = await repo.version(v);
      if (!version || version.character !== id || version.asset !== asset) throw notFound("That version isn't part of this sheet");
      return version.values;
    },
    /** The table uses this file (and, for a PDF, this version of what's typed; none = the sheet as it is now, kept as a version). */
    async choose(userId: number, rawSession: unknown, characterId: unknown, data: Record<string, unknown>): Promise<CharacterAudit> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const c = await onTable(sessionId, characterId), asset = idOf(data.asset), file = c.files.find(f => f.id === asset);
      if (!file) throw notFound("That file isn't part of this sheet");
      let version: number | null = null;
      if (file.type === "pdf") {
        const v = idOf(data.version), found = v ? await repo.version(v) : null;
        if (v && (!found || found.character !== c.id || found.asset !== file.id)) throw notFound("That version isn't part of this sheet");
        version = found ? found.id : await repo.addVersion(c.id, file.id, await repo.sheetValues(c.id, file.id), false);
        await repo.sealVersion(version);
      }
      await repo.choose(sessionId, c.id, file.id, version, userId);
      tellTables(c.id, file.id, [sessionId]);
      return { character: c, versions: await repo.versions(c.id), choice: await repo.choice(sessionId, c.id) };
    },
    /** One of the character's sheet files, to look at while auditing. */
    async auditFile(userId: number, rawSession: unknown, characterId: unknown, assetId: unknown): Promise<SheetFile> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const { id } = await onTable(sessionId, characterId), asset = idOf(assetId), file = asset ? await repo.storedFile(id, asset) : null;
      if (!file) throw notFound("That file isn't part of this sheet");
      return file;
    },
    async auditPortrait(userId: number, rawSession: unknown, characterId: unknown): Promise<StoredFile> {
      const sessionId = textOf(rawSession);
      await runs(sessionId, userId);
      const file = await repo.portraitFile((await onTable(sessionId, characterId)).id);
      if (!file) throw notFound("No picture");
      return file;
    },
  };
}
export type CharacterService = ReturnType<typeof createCharacterService>;
