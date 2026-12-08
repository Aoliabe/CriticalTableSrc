// transfer.ts — getting hold of a file on the table: from this browser, another player, or its owner's cloud.
import { LIMITS, type AssetMeta } from "@criticaltable/shared";
import { getAsset, putAsset } from "../../shared/assetStore";
import { socket } from "../network/sockets";
import { table } from "../store/tableStore";
import { sha256 } from "./fingerprint";
import { sendFile, setupPeers } from "./peers";
import { t } from "../../i18n/i18n";

const PEER_WAIT_MS = 20_000;        // give up on players after this long and try the saved copy

/** Tells the table that this browser can share the file. */
const announce = (assetId: string) => socket.emit("asset:have", { assetId });

async function keep(assetId: string, blob: Blob) {
  await putAsset(assetId, blob);
  announce(assetId);
}

/** A file someone just chose here: kept in this browser and offered to the others. */
export async function registerLocalAsset(file: File): Promise<AssetMeta> {
  if (file.size > LIMITS.assetBytes) throw new Error(t("files.tooLarge200"));
  const assetId = await sha256(file);
  await keep(assetId, file);
  return { assetId, name: file.name, mime: file.type, size: file.size };
}

// ------------------------------------------------------------------ asking for one
/** A file that's on its way; everyone who needs it waits for the same one. */
type Waiting = { promise: Promise<Blob>; arrived: (b: Blob) => void; noPeer: () => void };
const waiting = new Map<string, Waiting>();

/**
 * The file for `meta`: from this browser's saved copy, else from another player online (peer-to-peer), else from its
 * owner's cloud library through the server. Throws when none has it.
 */
export async function ensureAsset({ assetId }: AssetMeta): Promise<Blob> {
  const mine = await getAsset(assetId);
  if (mine) { announce(assetId); return mine; }
  return (waiting.get(assetId) ?? ask(assetId)).promise;
}

function ask(assetId: string): Waiting {
  let arrived!: Waiting["arrived"], noPeer!: Waiting["noPeer"];
  const fromPeer = new Promise<Blob | null>(ok => { arrived = ok; noPeer = () => ok(null); });
  // a player may have it but never manage to send it (firewall, closed tab…)
  const timer = setTimeout(noPeer, PEER_WAIT_MS);
  const promise = (async () => {
    try {
      const blob = (await fromPeer) ?? (await fromCloud(assetId));
      if (!blob) throw new Error(t("files.couldNotReceive"));
      return blob;
    } finally {
      clearTimeout(timer);
      waiting.delete(assetId);
    }
  })();
  const w = { promise, arrived, noPeer };
  waiting.set(assetId, w);
  socket.emit("asset:want", { assetId });
  return w;
}

/** Asks the server for the saved copy in its owner's cloud (only works for files the table uses). */
async function fromCloud(assetId: string): Promise<Blob | null> {
  try {
    const r = await fetch(`/api/session-asset/${encodeURIComponent(table.getState().sessionId)}/${assetId}`);
    if (!r.ok) return null;
    const blob = await r.blob();
    if ((await sha256(blob)) !== assetId) console.warn("The saved copy differs from the original file; using it anyway.");
    await keep(assetId, blob);
    return blob;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ with the other players
export function setupTransfers() {
  socket.on("asset:send", async ({ assetId, to }) => {
    const blob = await getAsset(assetId);
    if (blob) await sendFile(to, assetId, blob);
  });
  socket.on("asset:unavailable", ({ assetId }) => waiting.get(assetId)?.noPeer());
  setupPeers({
    wants: assetId => waiting.has(assetId),
    async received(assetId, blob) {
      if ((await sha256(blob)) !== assetId) return waiting.get(assetId)?.noPeer();       // not what we asked for
      waiting.get(assetId)?.arrived(blob);
      await keep(assetId, blob);
    },
  });
}
