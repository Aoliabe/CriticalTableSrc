// cards.service.ts — your public player card: editing it, and showing it to those you chose (never to someone you blocked).
import {
  CARD, CARD_AUDIENCES, CARD_LANGUAGES, I_AM, WEEK_HOURS,
  type CardAudience, type CardCharacter, type CardFields, type IAm, type PlayerCard,
} from "@criticaltable/shared";
import { idOf, nameLine, oneLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { CardCharacterRow, CardRepository, CardRow } from "./cards.repository";

const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const listOf = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);
/** Until a card is saved: friends and table mates see it. */
const DEFAULT_SEEN: CardAudience[] = ["friends", "played"];

function fieldsOf(r: CardRow): CardFields {
  const saved = r.seen_by !== null;
  return {
    bio: r.bio ?? "",
    iAm: has(I_AM, r.i_am) ? r.i_am : null,
    languages: saved ? listOf(r.languages) : has(CARD_LANGUAGES, r.language) ? [r.language] : [],
    systems: listOf(r.systems),
    hours: r.hours?.length === WEEK_HOURS ? r.hours : "0".repeat(WEEK_HOURS),
    looking: !!r.looking,
    seenBy: saved ? listOf(r.seen_by).filter(a => has(CARD_AUDIENCES, a)) as CardAudience[] : DEFAULT_SEEN,
  };
}
const characterOf = (c: CardCharacterRow): CardCharacter =>
  ({ id: c.id, name: c.name, note: c.note, portrait: c.portraitType ? { type: c.portraitType, crop: c.crop } : null });

/** What the page sent, cut to size; anything odd is dropped. */
function clean(data: Record<string, unknown>) {
  const bio = textOf(data.bio).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, CARD.bio);
  const iAm: IAm | null = has(I_AM, data.iAm) ? data.iAm : null;
  const pick = <T extends string>(list: readonly T[], v: unknown) => (Array.isArray(v) ? list.filter(x => v.includes(x)) : []);
  const systems = [...new Set((Array.isArray(data.systems) ? data.systems : textOf(data.systems).split(","))
    .map(s => nameLine(s, CARD.systemName).replace(/,/g, "")).filter(Boolean))].slice(0, CARD.systems);
  const hours = textOf(data.hours);
  if (hours && !new RegExp(`^[01]{${WEEK_HOURS}}$`).test(hours)) throw invalid("Those hours aren't valid");
  const shown: { id: number; note: string }[] = [];
  for (const c of Array.isArray(data.characters) ? data.characters : []) {
    const id = idOf((c as { id?: unknown })?.id);
    if (id && !shown.some(s => s.id === id)) shown.push({ id, note: oneLine((c as { note?: unknown }).note, CARD.characterNote) });
  }
  if (shown.length > CARD.characters) throw invalid(`At most ${CARD.characters} characters on the card`);
  return {
    card: { bio, iAm, languages: pick(CARD_LANGUAGES, data.languages).join(","), systems: systems.join(","),
            hours: hours || "0".repeat(WEEK_HOURS), looking: !!data.looking, seenBy: pick(CARD_AUDIENCES, data.seenBy).join(",") },
    shown,
  };
}

export function createCardService({ repo }: { repo: CardRepository }) {
  /** May `viewer` see `owner`'s card? */
  async function maySee(viewer: number, owner: number, seenBy: CardAudience[]) {
    if (viewer === owner) return true;
    if (await repo.blocks(owner, viewer)) return false;
    if (seenBy.includes("public")) return true;
    if (seenBy.includes("friends") && await repo.areFriends(viewer, owner)) return true;
    if (seenBy.includes("played") && await repo.playTogether(viewer, owner)) return true;
    return false;                                       // "guild": once there are guilds
  }
  async function seen(viewer: number, rawOwner: unknown) {
    const owner = idOf(rawOwner);
    const row = owner ? await repo.card(owner) : null;
    if (!row) throw notFound("User not found");
    const fields = fieldsOf(row);
    if (!(await maySee(viewer, row.user_id, fields.seenBy))) throw forbidden("This card isn't shared with you");
    return { row, fields };
  }

  return {
    /** Your card to edit: its fields, and all your characters (which are on it, with their lines). */
    async mine(userId: number) {
      const row = await repo.card(userId);
      if (!row) throw notFound("User not found");
      const characters = await repo.characters(userId, false);
      return { fields: fieldsOf(row), characters: characters.map(c => ({ ...characterOf(c), onCard: c.onCard })) };
    },
    async save(userId: number, data: Record<string, unknown>) {
      const { card, shown } = clean(data);
      await repo.save(userId, card);
      await repo.showCharacters(userId, shown);
    },

    /** Someone's card, if they show it to you. */
    async view(viewer: number, rawOwner: unknown): Promise<PlayerCard> {
      const { row, fields } = await seen(viewer, rawOwner);
      const [picture, characters] = await Promise.all([repo.pictureFile(row.user_id), repo.characters(row.user_id, true)]);
      const { seenBy: _, ...shown } = fields;
      return {
        ...shown, id: row.user_id, name: row.display_name, since: new Date(row.created_at).toISOString(),
        picture: picture && { type: picture.type, crop: picture.crop }, characters: characters.map(characterOf),
      };
    },
    async pictureFile(viewer: number, rawOwner: unknown): Promise<StoredFile> {
      const { row } = await seen(viewer, rawOwner);
      const file = await repo.pictureFile(row.user_id);
      if (!file) throw notFound("No picture");
      return file;
    },
    /** A character's portrait: on the card, or any of yours (for the preview while you edit). */
    async portraitFile(viewer: number, rawOwner: unknown, rawCharacter: unknown): Promise<StoredFile> {
      const { row } = await seen(viewer, rawOwner);
      const id = idOf(rawCharacter);
      const file = id ? await repo.portraitFile(row.user_id, id, viewer !== row.user_id) : null;
      if (!file) throw notFound("No picture");
      return file;
    },
  };
}
export type CardService = ReturnType<typeof createCardService>;
