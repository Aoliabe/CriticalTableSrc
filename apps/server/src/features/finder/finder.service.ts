// finder.service.ts — a table's public card (its owner and admins edit it) and the Session Finder that lists public tables.
import {
  CARD_LANGUAGES, FINDER_MODES, TABLE_CARD, WEEK_HOURS, type Crop, type TableCard, type TableCardFields,
} from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { invalid, notFound } from "../../core/errors";
import type { StoredFile } from "../../core/files";
import type { Access } from "../sessions/access";
import type { FinderRepository, TableCardRow } from "./finder.repository";

type Picture = (StoredFile & { type: string; crop: Crop }) | null;
export type FinderNeeds = {
  repo: FinderRepository;
  access: Access;
  /** someone's profile picture */
  pictureOf(userId: number): Promise<Picture>;
};

const NO_HOURS = "0".repeat(WEEK_HOURS);
const HOURS = new RegExp(`^[01]{${WEEK_HOURS}}$`);
const spots = (v: unknown) => Math.max(0, Math.min(TABLE_CARD.spots, Math.floor(Number(v)) || 0));
const RESULTS = 50;

function fieldsOf(r: TableCardRow): TableCardFields {
  return {
    system: r.system_name ?? "", languages: (r.languages ?? "").split(",").filter(Boolean),
    hours: r.hours?.length === WEEK_HOURS ? r.hours : NO_HOURS, about: r.about ?? "",
    playerSpots: r.player_spots ?? 0, spectatorSpots: r.spectator_spots ?? 0,
  };
}
/** Every hour the table plays is one of these (and it says when it plays). */
const fits = (table: string, free: string) => table.includes("1") && [...table].every((h, i) => h === "0" || free[i] === "1");

export function createFinderService({ repo, access, pictureOf }: FinderNeeds) {
  async function cardOf(r: TableCardRow): Promise<TableCard> {
    const picture = await pictureOf(r.user_id);
    return { ...fieldsOf(r), id: r.session_id, name: r.name, players: Number(r.players), spectators: Number(r.spectators),
             owner: { id: r.user_id, name: r.display_name, picture: picture && { type: picture.type, crop: picture.crop } } };
  }
  async function row(sessionId: string) {
    const r = await repo.card(sessionId);
    if (!r) throw notFound("Session not found");
    return r;
  }

  return {
    /** The card to edit, and whether the table is listed. Owner and admins only. */
    async edit(userId: number, sessionId: string) {
      await access.manages(sessionId, userId);
      const r = await row(sessionId);
      return { public: !!r.public, card: await cardOf(r) };
    },
    async save(userId: number, sessionId: string, data: Record<string, unknown>) {
      await access.manages(sessionId, userId);
      const hours = textOf(data.hours);
      if (hours && !HOURS.test(hours)) throw invalid("Those hours aren't valid");
      const about = textOf(data.about).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, "")
        .replace(/\n{3,}/g, "\n\n").trim().slice(0, TABLE_CARD.about);
      await repo.save(sessionId, {
        system: nameLine(data.system, TABLE_CARD.system), about, hours: hours || NO_HOURS,
        languages: CARD_LANGUAGES.filter(l => Array.isArray(data.languages) && data.languages.includes(l)).join(","),
        playerSpots: spots(data.playerSpots), spectatorSpots: spots(data.spectatorSpots),
      });
    },
    async setPublic(userId: number, sessionId: string, on: unknown) {
      await access.manages(sessionId, userId);
      await row(sessionId);
      await repo.setPublic(sessionId, on === true);
    },
    /** The tables you run, to edit their cards. */
    managed: (userId: number) => repo.managed(userId).then(rows => rows.map(r => ({ id: r.session_id, name: r.name, public: !!r.public }))),

    /** Public tables with free spots for what you look for, that fit your free hours (when you give them). */
    async search(viewer: number, q: Record<string, unknown>): Promise<TableCard[]> {
      const mode = FINDER_MODES.find(m => m === q.mode) ?? "play";
      const language = CARD_LANGUAGES.find(l => l === q.language) ?? "";
      const free = textOf(q.hours);
      const rows = (await repo.search({
        viewer, spots: mode === "play" ? "player_spots" : "spectator_spots", system: nameLine(q.system, TABLE_CARD.system), language,
      })).filter(r => !HOURS.test(free) || !free.includes("1") || fits(fieldsOf(r).hours, free));
      return Promise.all(rows.slice(0, RESULTS).map(cardOf));
    },

    /** The owner's picture, on a public table's card (or for those who run it). */
    async ownerPicture(viewer: number, sessionId: string): Promise<StoredFile> {
      const r = await row(sessionId);
      if (!r.public) await access.manages(sessionId, viewer);
      const file = await pictureOf(r.user_id);
      if (!file) throw notFound("No picture");
      return file;
    },
  };
}
export type FinderService = ReturnType<typeof createFinderService>;
