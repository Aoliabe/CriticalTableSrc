// news.ts — what's new, newest first. A new one gets the next id: that's how the profile knows what someone hasn't read yet.
import type { Lang } from "../../i18n/i18n";

export type News = {
  id: number; /** year-month-day */ on: string; title: string;
  /** in each language; English when one is missing */ text: Partial<Record<Lang, string>> & { en: string };
  /** clicking it opens this page */ link?: string;
};

export const NEWS: News[] = [
  { id: 1, on: "2026-11-25", title: "CriticalTable", text: { en: "Goblin balloons feature coming soon!", pt: "Balões de goblin chegando em breve!" } },
];
