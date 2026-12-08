// terms.service.ts — the terms of service: everyone reads and accepts the ones in force; admins correct them or publish new
// ones (then everyone accepts again, and a news item says so). The privacy policy is kept the same way, but nobody accepts it.
// Admins also write news items for everyone's profile.
import { TERMS_MAX } from "@criticaltable/shared";
import { idOf, textOf } from "../../core/clean";
import { conflict, invalid, notFound } from "../../core/errors";
import type { Doc, TermsRepository } from "./terms.repository";

export type TermsNeeds = { repo: TermsRepository; log(adminId: number, action: string, target: string, note?: string): Promise<void> };

export const NEWS_TITLE_MAX = 200, NEWS_TEXT_MAX = 5000, NEWS_LINK_MAX = 500;

export function createTermsService({ repo, log }: TermsNeeds) {
  async function current(doc: Doc = "terms") {
    const terms = await repo.current(doc);
    if (!terms) throw notFound(doc === "terms" ? "There are no terms of service yet" : "There is no privacy policy yet");
    return terms;
  }
  const textOfTerms = (v: unknown) => {
    const text = textOf(v).replace(/\r\n/g, "\n").trim();
    if (!text) throw invalid("Write the terms");
    if (text.length > TERMS_MAX) throw invalid(`Keep it under ${TERMS_MAX} characters`);
    return text;
  };

  /** `minor`: a fix in the version in force, nobody is asked again and no news. Otherwise a new version. */
  async function save(adminId: number, data: { text?: unknown; minor?: unknown }, doc: Doc = "terms") {
    const text = textOfTerms(data.text);
    const now = await repo.current(doc);
    if (now && text === now.text) throw invalid("Nothing changed");
    if (data.minor === true && now) {
      await repo.correct(now.version, text);
      await log(adminId, `${doc}-fix`, `${doc} ${now.version}`);
      return { version: now.version, minor: true };
    }
    const version = await repo.publish(text, adminId, doc);
    await log(adminId, doc, `${doc} ${version}`, doc === "terms" ? "everyone accepts again" : "");
    return { version, minor: false };
  }

  return {
    async forUser(userId: number) {
      return { ...(await current()), accepted: await repo.accepted(userId) };
    },
    /** Only the version they were shown: if the terms changed meanwhile, they read the new ones first. */
    async accept(userId: number, rawVersion: unknown) {
      const terms = await current();
      if (idOf(rawVersion) !== terms.version) throw conflict("The terms changed: please read them again");
      await repo.accept(userId);
    },
    news: () => repo.news(),

    current,
    save,
    privacy: () => current("privacy"),
    savePrivacy: (adminId: number, data: { text?: unknown; minor?: unknown }) => save(adminId, data, "privacy"),

    /** A news item in everyone's profile. */
    async post(adminId: number, data: { title?: unknown; text?: unknown; link?: unknown }) {
      const title = textOf(data.title).trim(), text = textOf(data.text).replace(/\r\n/g, "\n").trim(), link = textOf(data.link).trim();
      if (!title || !text) throw invalid("Write a title and a text");
      if (title.length > NEWS_TITLE_MAX || text.length > NEWS_TEXT_MAX) throw invalid("The news item is too long");
      if (link && (link.length > NEWS_LINK_MAX || !/^https?:\/\/\S+$/.test(link))) throw invalid("The link must start with https://");
      const id = await repo.post(title, text, link || null, adminId);
      await log(adminId, "news", `news ${id}`, title);
      return { id };
    },
    async unpost(adminId: number, rawId: unknown) {
      const id = idOf(rawId);
      if (!id || !(await repo.unpost(id))) throw notFound("No such news item");
      await log(adminId, "news-remove", `news ${id}`);
    },
  };
}
export type TermsService = ReturnType<typeof createTermsService>;
