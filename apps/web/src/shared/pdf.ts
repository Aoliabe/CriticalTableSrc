// pdf.ts — PDFs with pdf.js, loaded only when one is opened. What's written inside a PDF never runs.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";

export type { PDFDocumentProxy, PDFPageProxy };

/** Files pdf.js asks for by name: fonts every reader has, and decoders of pictures. */
const FILES: Record<string, string> = Object.fromEntries(Object.entries({
  ...import.meta.glob<string>("../../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}", { query: "?url", import: "default", eager: true }),
  ...import.meta.glob<string>("../../../../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm", { query: "?url", import: "default", eager: true }),
}).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]));

class Data {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = FILES[filename];
    if (!url) throw new Error(`No ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

export async function openPdf(url: string): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({
    url, withCredentials: true, enableXfa: false, BinaryDataFactory: Data, useWorkerFetch: false, verbosity: 0,
  } as Parameters<typeof pdfjs.getDocument>[0]).promise;
}

/** Draws a page `width` pixels wide, with what its fields show and what's written in them (its document's annotationStorage);
 *  with `forms`, without its fields, that are written in over it. */
export async function drawPage(page: PDFPageProxy, canvas: HTMLCanvasElement, width: number, started: (task: RenderTask) => void, forms = false) {
  const { AnnotationMode } = await import("pdfjs-dist");
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const task = page.render({ canvas, viewport, annotationMode: forms ? AnnotationMode.ENABLE_FORMS : AnnotationMode.ENABLE_STORAGE });
  Object.assign(canvas, { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
  started(task);
  await task.promise;
}
