let layer: HTMLElement | null = null;

/** Where tokens and rulers are drawn: on the table, above the map and the grid. */
export function tokenLayer(): HTMLElement {
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "tokenLayer";
    document.getElementById("tabletop")!.append(layer);
  }
  return layer;
}
