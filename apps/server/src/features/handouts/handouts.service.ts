// handouts.service.ts — handouts of a session. Players only know of those they're shown, and not who else was.
import {
  LIMITS, YOUTUBE_MIME, canManageHandouts, canSeeHandout, isHandoutFile, isYoutubeId, personKey, seesHidden, youtubeAsset,
  type AssetMeta, type Handout, type HandoutChanges, type Identity, type ShownTo,
} from "@criticaltable/shared";
import { idOf, oneLine } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Access } from "../sessions/access";
import type { HandoutRepository, KeptHandout } from "./handouts.repository";

export type HandoutNeeds = {
  repo: HandoutRepository;
  access: Access;
  live: Live;
  /** checks a file someone puts on the table */
  cleanAsset(who: Identity, raw: unknown): Promise<AssetMeta>;
  /** everyone was shown one */
  shown?(sessionId: string, h: Handout): void;
};

const MAX_PEOPLE = 200;
const textOfHandout = (v: string) => v.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, LIMITS.handoutText);
const peopleIn = (v: unknown): ShownTo => (v === "all" ? "all"
  : Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && /^[ug]:[\w-]{1,64}$/.test(k)))].slice(0, MAX_PEOPLE) : []);
/** As players get it. */
const plain = ({ to: _, ...h }: KeptHandout): Handout => h;

export function createHandoutService({ repo, access, live, cleanAsset, shown }: HandoutNeeds) {
  async function runner(sessionId: string, who: Identity) {
    if (!canManageHandouts(await access.belongs(sessionId, who))) throw forbidden("Only the owner, an admin or the master can do that");
  }
  async function find(sessionId: string, id: unknown): Promise<KeptHandout> {
    const n = idOf(id), h = n && await repo.find(sessionId, n);
    if (!h) throw notFound("That handout is gone");
    return h;
  }
  async function file(who: Identity, raw: any): Promise<AssetMeta | null> {
    if (raw === null || raw === undefined) return null;
    if (raw.mime === YOUTUBE_MIME) {                               // YouTube's player plays it: there's no file
      const id = String(raw.assetId ?? "").slice("youtube:".length);
      if (!isYoutubeId(id)) throw invalid("That isn't a YouTube video");
      return { ...youtubeAsset(id, oneLine(raw.name, LIMITS.assetName)), by: personKey(who) };
    }
    const asset = { ...(await cleanAsset(who, raw)), by: personKey(who) };
    if (!isHandoutFile(asset.mime)) throw invalid("A handout is a picture, a video or a PDF");
    return asset;
  }
  /** Those who may see it get it; those who no longer may, lose it. */
  async function tell(sessionId: string, now: KeptHandout, before: ShownTo) {
    live.toRunners(sessionId).emit("handout:put", now);
    await live.toEach(sessionId, (role, key, emit) => {
      if (seesHidden(role)) return;
      if (canSeeHandout(role, key, now.to)) emit("handout:put", plain(now));
      else if (canSeeHandout(role, key, before)) emit("handout:gone", { id: now.id });
    });
  }

  const service = {
    async list(sessionId: string, who: Identity): Promise<Handout[]> {
      const role = await access.belongs(sessionId, who), key = personKey(who), all = await repo.list(sessionId);
      return seesHidden(role) ? all : all.filter(h => canSeeHandout(role, key, h.to)).map(plain);
    },

    async add(sessionId: string, who: Identity, raw: any): Promise<Handout> {
      await runner(sessionId, who);
      if ((await repo.list(sessionId)).length >= LIMITS.handouts) throw invalid("That's a lot of handouts: delete some first");
      const id = await repo.add(sessionId, {
        title: oneLine(raw?.title, LIMITS.handoutTitle), text: typeof raw?.text === "string" ? textOfHandout(raw.text) : "", asset: await file(who, raw?.asset),
      });
      const h = await find(sessionId, id);
      live.toRunners(sessionId).emit("handout:put", h);
      return h;
    },

    async change(sessionId: string, who: Identity, id: unknown, raw: any): Promise<Handout> {
      await runner(sessionId, who);
      const h = await find(sessionId, id), c: HandoutChanges = {};
      if (typeof raw?.title === "string") c.title = oneLine(raw.title, LIMITS.handoutTitle);
      if (typeof raw?.text === "string") c.text = textOfHandout(raw.text);
      if (raw && "asset" in raw) c.asset = await file(who, raw.asset);
      if (raw && "to" in raw) c.to = peopleIn(raw.to);
      await repo.change(h.id, c);
      const now: KeptHandout = { ...h, ...c, to: c.to ?? h.to };
      await tell(sessionId, now, h.to);
      return now;
    },

    /** Opens on the screen of those it's shown to, and stays with them. */
    async show(sessionId: string, who: Identity, id: unknown, to: unknown): Promise<Handout> {
      const people = peopleIn(to);
      if (people !== "all" && !people.length) throw invalid("Choose who sees it");
      const h = await service.change(sessionId, who, id, { to: people });
      await live.toEach(sessionId, (role, key, emit) => { if (!seesHidden(role) && canSeeHandout(role, key, people)) emit("handout:show", { id: h.id }); });
      if (people === "all") shown?.(sessionId, h);
      return h;
    },

    async remove(sessionId: string, who: Identity, id: unknown) {
      await runner(sessionId, who);
      const h = await find(sessionId, id);
      await repo.remove(h.id);
      await live.toEach(sessionId, (role, key, emit) => { if (canSeeHandout(role, key, h.to)) emit("handout:gone", { id: h.id }); });
    },

    // ---------------------------------------------------------------- their files
    /** The library item a file can be fetched from, for someone who may see a handout with it. */
    async sourceOf(sessionId: string, who: Identity, assetId: string): Promise<number | null> {
      const role = await access.roleOf(sessionId, who), key = personKey(who);
      return (await repo.list(sessionId)).find(h => h.asset?.assetId === assetId && h.asset.lib && canSeeHandout(role, key, h.to))?.asset!.lib ?? null;
    },
    /** A copy of a file was saved there. */
    async attachSource(sessionId: string, assetId: string, lib: number) {
      for (const h of await repo.list(sessionId))
        if (h.asset?.assetId === assetId && h.asset.lib !== lib) await repo.change(h.id, { asset: { ...h.asset, lib } });
    },
  };
  return service;
}
export type HandoutService = ReturnType<typeof createHandoutService>;
