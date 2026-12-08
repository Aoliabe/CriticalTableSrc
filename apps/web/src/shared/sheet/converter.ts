// converter.ts — runs a master's converter script (System → Sheets; docs/sheet-converter-script.md) on a character file, sealed off
// from the page: the code is someone else's, and it runs in every player's browser. It gets the file's data and can only give back
// what `convert(data)` returns; it can't see the page, the login or the cookies, nor reach the network.
//   - a hidden <iframe sandbox="allow-scripts">: an origin of its own (opaque), so nothing of ours is reachable from it;
//   - its own policy: no network at all (connect-src 'none'), scripts only its own and the worker's;
//   - the code runs in a worker started inside it, which is stopped after `ms`: an endless loop doesn't freeze the table.
// What comes back is only data; the caller still checks it as a sheet (parseSheetJson).

/**
 * The page inside the frame: takes `{ code, data, ms }`, answers `{ ok, out }`, `{ ok: false, error }`, or `{ ok: false, skip: true }`
 * when the script's `accepts(data)` (if it has one) says the file isn't its own.
 */
const FRAME = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">
<script>
onmessage = function (e) {
  if (e.source !== parent) return;
  var ask = e.data || {}, done = false;
  function answer(a) { if (done) return; done = true; clearTimeout(timer); worker && worker.terminate(); parent.postMessage(a, "*"); }
  var body = String(ask.code) + "\\n;onmessage = async function (e) {" +
    "try { if (typeof convert !== 'function') throw new Error('The script has no convert(data) function');" +
    " if (typeof accepts === 'function' && !(await accepts(e.data))) { postMessage({ ok: false, skip: true }); return; }" +
    " var out = await convert(e.data); postMessage({ ok: true, out: typeof out === 'string' ? out : JSON.stringify(out) }); }" +
    "catch (err) { postMessage({ ok: false, error: String(err && err.message || err) }); } };";
  var worker = null, timer = setTimeout(function () { answer({ ok: false, error: "timeout" }); }, ask.ms);
  try {
    worker = new Worker(URL.createObjectURL(new Blob([body], { type: "text/javascript" })));
    worker.onmessage = function (m) { answer(m.data); };
    worker.onerror = function (err) { err.preventDefault(); answer({ ok: false, error: String(err.message || "The script failed") }); };
    worker.postMessage(ask.data);
  } catch (err) { answer({ ok: false, error: String(err && err.message || err) }); }
};
parent.postMessage({ ready: true }, "*");
</script>`;

export class ConverterError extends Error {
  /** the script's `accepts(data)` said the file isn't its own */
  constructor(message: string, readonly skipped = false) { super(message); }
}

/** What the script made of `data` (parsed JSON), as text; throws ConverterError with the script's own words when it fails. */
export function runConverter(code: string, data: unknown, ms = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    let sent = false;
    const end = () => { window.removeEventListener("message", heard); clearTimeout(guard); frame.remove(); };
    // the frame's own clock stops the worker; this one is for a frame that never answers at all
    const guard = setTimeout(() => { end(); reject(new ConverterError("timeout")); }, ms + 3000);
    function heard(e: MessageEvent) {
      if (e.source !== frame.contentWindow || !e.data || typeof e.data !== "object") return;
      if (e.data.ready) {
        if (sent) return;
        sent = true;
        frame.contentWindow!.postMessage({ code, data, ms }, "*");     // an opaque origin can't be named; it's only the player's file
        return;
      }
      end();
      if (e.data.ok && typeof e.data.out === "string") resolve(e.data.out);
      else if (e.data.skip === true) reject(new ConverterError("skipped", true));
      else reject(new ConverterError(typeof e.data.error === "string" ? e.data.error.slice(0, 300) : "The script failed"));
    }
    window.addEventListener("message", heard);
    frame.srcdoc = FRAME;
    document.body.appendChild(frame);
  });
}
