import type { Point } from "@criticaltable/shared";
import { toast } from "../../../shared/notice";
import { changeToken } from "../../store/actions";

/** Moves a token for everyone. */
export function moveToken(id: string, to: Point) {
  changeToken(id, to).catch(e => toast((e as Error).message, "err"));
}
