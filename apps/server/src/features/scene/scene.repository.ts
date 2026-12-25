// scene.repository.ts — the maps of each session and what's on them (session_maps), their grids (grid_settings), and what's chosen for the table (session_scenes).
import { cleanGrid, cleanLights, cleanSystem, isHpView, isLight, type MapLight, type Background, type Picture, type Area, type Exit, type Wall, type Drawing, type Fight, type Fog, type PackedShades, type Grid, type HpView, type Light, type System, type Token } from "@criticaltable/shared";
import type { Db } from "../../core/db";

export type SavedMap = { id: string; name: string; background: Background | null; /** null: from before scenes */ pictures: Picture[] | null; walls: Wall[]; entrance: Area | null; exits: Exit[]; grid: Grid | null; tokens: Token[]; fight: Fight | null; fog: Fog | null; shades: PackedShades | null; light: Light; lights: MapLight[]; drawings: Drawing[] };
export type SavedTable = { maps: SavedMap[]; active: string | null; monsterHp: HpView | null; sharedSight: boolean; spectatorsSeeAll: boolean; system: System; measures: boolean };

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v ?? null);

const gridOf = (r: any): Grid => cleanGrid({
  type: r.grid_type, width: r.cell_width, height: r.cell_height, xOffset: r.x_offset, yOffset: r.y_offset, show: !!r.show_grid,
  color: r.grid_color, alpha: r.grid_alpha, perCell: r.per_cell, unit: r.unit, diagonals: r.diagonals,
});

export const createSceneRepository = (db: Db) => ({
  async load(sessionId: string): Promise<SavedTable> {
    const table = await db.row("SELECT active_map, settings FROM session_scenes WHERE session_id = ?", [sessionId]);
    const maps = await db.rows(
      `SELECT m.map_id, m.name, m.background, m.pictures, m.walls, m.entrance, m.exits, m.tokens, m.fight, m.fog, m.shades, m.light, m.lights, m.drawings, g.map_id AS grid, g.grid_type, g.cell_width, g.cell_height, g.x_offset, g.y_offset,
              g.show_grid, g.grid_color, g.grid_alpha, g.per_cell, g.unit, g.diagonals
         FROM session_maps m LEFT JOIN grid_settings g ON g.map_id = m.map_id WHERE m.session_id = ? ORDER BY m.sort_order, m.created_at`, [sessionId]);
    const settings = parse(table?.settings);
    return {
      active: table?.active_map ?? null, monsterHp: isHpView(settings?.monsterHp) ? settings.monsterHp : null, sharedSight: settings?.sharedSight === true, spectatorsSeeAll: settings?.spectatorsSeeAll === true, system: cleanSystem(settings?.system), measures: !!settings?.system?.measures,
      maps: maps.map(r => ({
        id: r.map_id, name: r.name, background: parse(r.background), pictures: parse(r.pictures), walls: parse(r.walls) ?? [], entrance: parse(r.entrance), exits: parse(r.exits) ?? [], grid: r.grid && gridOf(r), tokens: parse(r.tokens) ?? [], fight: parse(r.fight), fog: parse(r.fog), shades: parse(r.shades),
        light: isLight(r.light) ? r.light : "normal", lights: cleanLights(parse(r.lights)), drawings: parse(r.drawings) ?? [],
      })),
    };
  },

  async saveTable(sessionId: string, t: { active: string; monsterHp: HpView; sharedSight: boolean; spectatorsSeeAll: boolean; system: System; order: string[] }) {
    await db.run(
      `INSERT INTO session_scenes (session_id, active_map, settings) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE active_map = VALUES(active_map), settings = VALUES(settings)`,
      [sessionId, t.active, JSON.stringify({ monsterHp: t.monsterHp, sharedSight: t.sharedSight, spectatorsSeeAll: t.spectatorsSeeAll, system: t.system })]);
    for (const [i, id] of t.order.entries()) await db.run("UPDATE session_maps SET sort_order = ? WHERE map_id = ?", [i, id]);
  },

  async saveMap(sessionId: string, order: number, m: SavedMap) {
    await db.run(
      `INSERT INTO session_maps (map_id, session_id, name, sort_order, background, pictures, walls, entrance, exits, tokens, fight, fog, shades, light, lights, drawings) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), sort_order = VALUES(sort_order), background = VALUES(background),
         pictures = VALUES(pictures), walls = VALUES(walls), entrance = VALUES(entrance), exits = VALUES(exits),
         tokens = VALUES(tokens), fight = VALUES(fight), fog = VALUES(fog), shades = VALUES(shades), light = VALUES(light), lights = VALUES(lights), drawings = VALUES(drawings)`,
      [m.id, sessionId, m.name, order, JSON.stringify(m.background), JSON.stringify(m.pictures), JSON.stringify(m.walls), JSON.stringify(m.entrance), m.exits.length ? JSON.stringify(m.exits) : null, JSON.stringify(m.tokens), JSON.stringify(m.fight),
        JSON.stringify(m.fog), m.shades && (m.shades.twilight || m.shades.dark) ? JSON.stringify(m.shades) : null, m.light, m.lights.length ? JSON.stringify(m.lights) : null, JSON.stringify(m.drawings)]);
    if (!m.grid) return;
    const g = m.grid;
    await db.run("REPLACE INTO grid_settings SET ?", [{
      map_id: m.id, grid_type: g.type, cell_width: g.width, cell_height: g.height, x_offset: g.xOffset, y_offset: g.yOffset, show_grid: g.show ? 1 : 0,
      grid_color: g.color, grid_alpha: g.alpha, per_cell: g.perCell, unit: g.unit, diagonals: g.diagonals,
    }]);
  },

  async removeMap(id: string) { await db.run("DELETE FROM session_maps WHERE map_id = ?", [id]); },

  /** The tables where a token stands for each of these characters (from the saved maps). */
  async tablesWith(characterIds: number[]): Promise<Map<number, { id: string; name: string }[]>> {
    const by = new Map<number, { id: string; name: string }[]>(characterIds.map(id => [id, []]));
    if (!characterIds.length) return by;
    const maps = await db.rows(
      `SELECT m.session_id, s.name, JSON_EXTRACT(m.tokens, '$[*].character') AS chars
         FROM session_maps m JOIN sessions s ON s.session_id = m.session_id
        WHERE JSON_OVERLAPS(JSON_EXTRACT(m.tokens, '$[*].character'), CAST(? AS JSON))`, [JSON.stringify(characterIds)]);
    for (const m of maps)
      for (const id of new Set<number | null>(parse(m.chars) ?? [])) {
        const tables = id === null ? undefined : by.get(id);
        if (tables && !tables.some(t => t.id === m.session_id)) tables.push({ id: m.session_id, name: m.name });
      }
    return by;
  },
});
export type SceneRepository = ReturnType<typeof createSceneRepository>;
