// The maps of a session. Players are at one of them; whoever runs the table may look at another, and prepare it.
import type { Drawing } from "./drawings";
import type { Fight } from "./fight";
import type { Fog, PackedShades } from "./fog";
import type { Grid } from "./grid";
import type { Background } from "./media";
import type { Picture } from "./scenes";
import { runsTable } from "./roles";
import type { Area, Exit } from "./scenes";
import type { Token } from "./tokens";
import type { Eye, Light, MapLight } from "./vision";
import type { Wall } from "./walls";

/**
 * Everything on a scene, as whoever gets it may know it. `background`: its first map, as its thumbnail; `pictures`: its maps
 * (the players get only those shown to them); `entrance`: where players' tokens that come to it are put; `exits`: areas that
 * lead to other scenes (both only for those who run the table).
 */
export type MapState = {
  id: string; background: Background | null; pictures: Picture[]; walls: Wall[]; entrance: Area | null; exits: Exit[];
  grid: Grid | null; tokens: Token[]; fight: Fight; fog: Fog | null; /** twilight and darkness painted on it */ shades: PackedShades; light: Light; lights: MapLight[]; drawings: Drawing[]; /** what they see with */ eyes: Eye[] | null;
};

/** A token in the list of maps. */
export type MapToken = Pick<Token, "id" | "name" | "asset" | "crop" | "owner" | "character" | "kind" | "hidden">;
/** A map in the list, only for those who run the table. */
export type MapSummary = { id: string; name: string; background: Background | null; pictures: Pick<Picture, "id" | "name" | "hidden">[]; tokens: MapToken[]; /** a fight has begun there */ fighting: boolean };
/** `active`: where the players are */
export type MapList = { maps: MapSummary[]; active: string };

export const canManageMaps = runsTable;
