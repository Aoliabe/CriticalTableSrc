// tabletop.ts — starts the tabletop: the map, the grid and the tokens, as the store says, and everything the mouse, the
// keyboard and fingers do on them. It's plain TypeScript: no React, and it knows nothing of the panels around it.
import { setupCamera } from "./camera";
import { setupDoors } from "./doors";
import { setupDrop } from "./drop";
import { setupFog } from "./fog/fogCanvas";
import { setupFogTools } from "./fog/fogTools";
import { setupGlow } from "./fog/glowCanvas";
import { setupShades } from "./fog/shadeCanvas";
import { setupSight } from "./fog/sightCanvas";
import { setupGrid } from "./grid";
import { setupMap } from "./map";
import { setupMusic } from "./music";
import { setupPassages } from "./passages";
import { setupSceneTools } from "./sceneTools";
import { setupTools } from "./tools/tools";
import { setupTokens } from "./tokens/tokens";
import { setupTouch } from "./touch";

export function setupTabletop() {
  setupCamera();
  setupGrid();
  setupFog();                      // before the picture it covers
  setupShades();
  setupGlow();
  setupSight();
  setupMap();
  setupTokens();
  setupFogTools();
  setupSceneTools();
  setupPassages();
  setupDoors();
  setupTools();
  setupDrop();
  setupTouch();
  setupMusic();
}
