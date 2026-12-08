// Handouts: a picture, a PDF or a text that whoever runs the table shows to everyone, or only to some.
import type { AssetMeta } from "./media";
import { runsTable, seesHidden } from "./roles";

/** Everyone, or these ("u:<id>" / "g:<id>"); nobody when empty. */
export type ShownTo = "all" | string[];
export type Handout = {
  id: number;
  title: string;
  text: string;
  asset: AssetMeta | null;
  /** only for those who run the table */
  to?: ShownTo;
};
export type HandoutChanges = Partial<Pick<Handout, "title" | "text" | "asset" | "to">>;

type AnyRole = string | null | undefined;
export const canManageHandouts = runsTable;
export const isShown = (to: ShownTo | undefined) => to === "all" || !!to?.length;
export const canSeeHandout = (role: AnyRole, key: string, to: ShownTo) => seesHidden(role) || to === "all" || to.includes(key);

/** What a handout may hold. */
export const isHandoutFile = (mime: string) => /^(image|video)\//.test(mime) || mime === "application/pdf";
