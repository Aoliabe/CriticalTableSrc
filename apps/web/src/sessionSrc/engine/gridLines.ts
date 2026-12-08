import type { GridType } from "@criticaltable/shared";

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  type: GridType,
  cellW: number,
  cellH: number,
  show: boolean,
  width: number,
  height: number,
  xOffset: number,
  yOffset: number
): void {
  ctx.clearRect(0, 0, width, height);
  if (!show) return;

  if (!ctx.strokeStyle) {
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
  };
  ctx.lineWidth = 1;

  if (type === "orthogonal") {
    // Standard square grid
    const normX = ((xOffset % cellW) + cellW) % cellW;
    const normY = ((yOffset % cellH) + cellH) % cellH;
    // Vertical lines
    for (let x = normX - cellW; x < width; x += cellW) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    // Horizontal lines
    for (let y = normY - cellH; y < height; y += cellH) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (type === "isometric") {
    const tileW = cellW;
    const tileH = cellH;
  
    // Normalize offsets
    const normX = ((xOffset % tileW) + tileW) % tileW;
    const normY = ((yOffset % tileH) + tileH) % tileH;
  
    for (let row = -1; row * tileH < height + tileH; row++) {
      for (let col = -1; col * tileW < width + tileW; col++) {
        const x = col * tileW + normX;
        const y = row * tileH + normY;
  
        // Draw one diamond cell
        ctx.beginPath();
        ctx.moveTo(x, y);                  // top
        ctx.lineTo(x + tileW / 2, y + tileH / 2); // right
        ctx.lineTo(x, y + tileH);          // bottom
        ctx.lineTo(x - tileW / 2, y + tileH / 2); // left
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else if (type === "hex") {
    const rx = cellW / 2; // horizontal radius
    const ry = cellH / 2; // vertical radius  
    // Horizontal distance between hex centers
    const horizSpacing = 1.5 * rx;  
    // Vertical distance between hex centers
    const vertSpacing = Math.sqrt(3) * ry;  
    const normX = ((xOffset % horizSpacing) + horizSpacing) % horizSpacing;
    const normY = ((yOffset % vertSpacing) + vertSpacing) % vertSpacing;
    for (let row = -1; row * vertSpacing < height + cellH; row++) {
      for (let col = -1; col * horizSpacing < width + cellW; col++) {
        const x = col * horizSpacing + rx + normX;  
        // Odd columns are staggered vertically
        const staggerY = (col % 2 !== 0) ? vertSpacing / 2 : 0;  
        const y = row * vertSpacing + ry + staggerY + normY;  
        drawHex(ctx, x, y, rx, ry);
      }
    }
  }
}
  
function drawHex(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    const px = x + rx * Math.cos(angle);
    const py = y + ry * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}