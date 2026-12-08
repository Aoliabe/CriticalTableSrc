import { DEFAULT_CROP, MAX_CROP_SCALE as MAX_SCALE, type Crop } from "@criticaltable/shared";
import { t } from "../i18n/i18n";


// The image keeps its own shape and covers the frame (the short side fits it); x and y are fractions of the
// frame size and `scale` zooms in from there, so the look is identical at any frame size.
export function clampCrop(c: Crop, ratio: number): Crop {
  const scale = Math.min(MAX_SCALE, Math.max(1, c.scale));
  const w = ratio >= 1 ? ratio : 1;
  const h = ratio >= 1 ? 1 : 1 / ratio;
  const lx = Math.max(0, (w * scale - 1) / 2);
  const ly = Math.max(0, (h * scale - 1) / 2);
  return { scale, x: Math.min(lx, Math.max(-lx, c.x)), y: Math.min(ly, Math.max(-ly, c.y)) };
}

/** Ratio (width / height) of a loaded image or video, or 1 while it's still loading. */
function ratioOf(el: HTMLElement) {
  const m = el as HTMLImageElement & HTMLVideoElement;
  const w = m.naturalWidth || m.videoWidth, h = m.naturalHeight || m.videoHeight;
  return w && h ? w / h : 1;
}

/**
 * Positions the media inside its frame. The frame is a size container, so `cqw`/`cqh` are
 * percentages of the frame: the whole picture stays reachable, not just a square crop of it.
 */
export function applyCrop(el: HTMLElement, c: Crop) {
  el.dataset.crop = JSON.stringify(c);
  const r = ratioOf(el);
  el.style.width = `${(r >= 1 ? r : 1) * 100}cqw`;
  el.style.height = `${(r >= 1 ? 1 : 1 / r) * 100}cqh`;
  el.style.transform = `translate(-50%, -50%) translate(${c.x * 100}cqw, ${c.y * 100}cqh) scale(${c.scale})`;
}

export function createMedia(url: string, type: string): HTMLImageElement | HTMLVideoElement {
  let m: HTMLImageElement | HTMLVideoElement;
  if (type === "video") {
    const v = document.createElement("video");
    v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
    m = v;
  } else {
    m = document.createElement("img");
  }
  m.className = "token-media";
  // once its real size is known, lay it out again with the last framing it was given
  m.addEventListener(m instanceof HTMLVideoElement ? "loadedmetadata" : "load", () => {
    const saved = m.dataset.crop;
    applyCrop(m, saved ? JSON.parse(saved) : DEFAULT_CROP);
  });
  m.src = url;
  return m;
}

export type FramingEditor = { getCrop(): Crop; isDirty(): boolean; frame: HTMLElement };

/** Zoom slider + drag to frame a picture in its circle. Each editor keeps its own framing. */
export function mountEditor(container: HTMLElement, url: string, type: string, initial: Crop = DEFAULT_CROP): FramingEditor {
  let crop: Crop = { ...initial };
  let dirty = false;
  let ratio = 1;

  const frame = document.createElement("div");
  frame.className = "token-frame token-editor-frame";
  const media = createMedia(url, type);
  frame.append(media);

  const slider = document.createElement("input");
  slider.type = "range"; slider.min = "1"; slider.max = String(MAX_SCALE); slider.step = "0.01";
  const reset = document.createElement("button");
  reset.type = "button"; reset.className = "grey-button"; reset.textContent = t("common.reset");
  const controls = document.createElement("div");
  controls.className = "token-editor-controls";
  controls.append(t("common.zoom"), slider, reset);

  // Keep the framing within the picture — but only once its real shape is known: clamping a saved
  // framing while the picture is still loading (shape unknown, taken as square) would throw away the
  // saved position along the picture's long side.
  let shapeKnown = false;
  const render = () => {
    if (shapeKnown) crop = clampCrop(crop, ratio);
    slider.value = String(crop.scale);
    applyCrop(media, crop);
  };
  const touch = () => { dirty = true; render(); };

  const setRatio = () => {
    const w = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
    const h = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
    if (w && h) { ratio = w / h; shapeKnown = true; render(); }
  };
  media.addEventListener(media instanceof HTMLVideoElement ? "loadedmetadata" : "load", setRatio);

  let drag: { px: number; py: number } | null = null;
  frame.addEventListener("pointerdown", e => { drag = { px: e.clientX, py: e.clientY }; frame.setPointerCapture(e.pointerId); });
  frame.addEventListener("pointermove", e => {
    if (!drag) return;
    // pan faster when zoomed in, so one drag across the frame can reach the far edge of the picture
    const size = frame.clientWidth || 1;
    crop.x += ((e.clientX - drag.px) / size) * crop.scale;
    crop.y += ((e.clientY - drag.py) / size) * crop.scale;
    drag = { px: e.clientX, py: e.clientY };
    touch();
  });
  const end = () => { drag = null; };
  frame.addEventListener("pointerup", end);
  frame.addEventListener("pointercancel", end);
  frame.addEventListener("wheel", e => {
    e.preventDefault();
    crop.scale *= e.deltaY < 0 ? 1.08 : 1 / 1.08;
    touch();
  }, { passive: false });
  slider.addEventListener("input", () => { crop.scale = Number(slider.value); touch(); });
  reset.onclick = () => { crop = { ...DEFAULT_CROP }; touch(); };

  container.replaceChildren(frame, controls);
  render();
  return { getCrop: () => ({ ...crop }), isDirty: () => dirty, frame };
}