// peers.ts — sending a file straight from one browser to another (WebRTC). The server only passes the signals on.
import { LIMITS, type TransferSignal } from "@criticaltable/shared";
import { socket } from "../network/sockets";

const CHUNK = 16 * 1024;            // safe in one message
const READ = 256 * 1024;            // how much of the file is read at a time
const HIGH_WATER = 1024 * 1024;     // more than this waiting to go out: pause
const LOW_WATER = 256 * 1024;

// STUN/TURN servers come from the server (TURN credentials are short-lived); kept a while, STUN alone if it won't say
const FALLBACK_ICE: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
const ICE_KEEP = 60 * 60 * 1000;
let ice: { at: number; servers: Promise<RTCIceServer[]> } | null = null;
function iceServers(): Promise<RTCIceServer[]> {
  if (ice && Date.now() - ice.at < ICE_KEEP) return ice.servers;
  const servers = new Promise<RTCIceServer[]>(ok => {
    const timer = setTimeout(() => { ice = null; ok(FALLBACK_ICE); }, 5000);
    socket.emit("asset:ice", {}, ({ iceServers }) => {
      clearTimeout(timer);
      if (!iceServers?.length) ice = null;      // not at a table yet: ask again next time
      ok(iceServers?.length ? iceServers : FALLBACK_ICE);
    });
  });
  ice = { at: Date.now(), servers };
  return servers;
}

type Meta = { assetId: string; size: number; mime: string };

/** What the rest of the files code does with transfers. */
export type Receiver = {
  /** true for a file we asked for: anything else is turned away */
  wants(assetId: string): boolean;
  /** everything has been sent (what arrived may still be wrong) */
  received(assetId: string, blob: Blob): void;
};

// ------------------------------------------------------------------ connections, one per transfer
type Link = { pc: RTCPeerConnection; ice: RTCIceCandidateInit[]; /** we know the other side's description */ ready: boolean };
const links = new Map<string, Link>();

// candidates may come before the description they belong to, even before the transfer itself
const MAX_EARLY = 32;
const early = new Map<string, RTCIceCandidateInit[]>();
function keepEarly(transferId: string, candidate: RTCIceCandidateInit) {
  const list = early.get(transferId);
  if (list) { if (list.length < MAX_EARLY) list.push(candidate); }
  else if (early.size < MAX_EARLY) {
    early.set(transferId, [candidate]);
    setTimeout(() => early.delete(transferId), 30_000);
  }
}

function signal(target: string, transferId: string, kind: TransferSignal["kind"], data: unknown) {
  socket.emit("asset:signal", { target, transferId, kind, data });
}

async function open(transferId: string, peer: string): Promise<Link> {
  const pc = new RTCPeerConnection({ iceServers: await iceServers() });
  pc.onicecandidate = e => { if (e.candidate) signal(peer, transferId, "ice", e.candidate); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") close(transferId); };
  const link: Link = { pc, ice: early.get(transferId) ?? [], ready: false };
  early.delete(transferId);
  links.set(transferId, link);
  return link;
}

function close(transferId: string) {
  links.get(transferId)?.pc.close();
  links.delete(transferId);
}

async function describe(link: Link, description: RTCSessionDescriptionInit) {
  await link.pc.setRemoteDescription(description);
  link.ready = true;
  for (const c of link.ice.splice(0)) await link.pc.addIceCandidate(c);
}

// ------------------------------------------------------------------ sending
export async function sendFile(to: string, assetId: string, blob: Blob) {
  const transferId = crypto.randomUUID();
  const { pc } = await open(transferId, to);
  const channel = pc.createDataChannel("asset", { ordered: true });
  channel.bufferedAmountLowThreshold = LOW_WATER;
  channel.onclose = () => close(transferId);
  channel.onopen = () => { pour(channel, assetId, blob).catch(() => close(transferId)); };    // the other side left
  await pc.setLocalDescription(await pc.createOffer());
  signal(to, transferId, "offer", pc.localDescription);
}

async function pour(channel: RTCDataChannel, assetId: string, blob: Blob) {
  channel.send(JSON.stringify({ type: "meta", assetId, size: blob.size, mime: blob.type }));
  for (let from = 0; from < blob.size; from += READ) {
    const part = await blob.slice(from, from + READ).arrayBuffer();
    for (let i = 0; i < part.byteLength; i += CHUNK) {
      if (channel.bufferedAmount > HIGH_WATER)
        await new Promise<void>(ok => { channel.onbufferedamountlow = () => { channel.onbufferedamountlow = null; ok(); }; });
      channel.send(part.slice(i, i + CHUNK));
    }
  }
  channel.send(JSON.stringify({ type: "done" }));
}

// ------------------------------------------------------------------ receiving
async function accept(from: string, transferId: string, offer: RTCSessionDescriptionInit, receiver: Receiver) {
  const link = await open(transferId, from);
  link.pc.ondatachannel = ({ channel }) => {
    channel.binaryType = "arraybuffer";
    receive(channel, receiver, () => close(transferId));
  };
  await describe(link, offer);
  await link.pc.setLocalDescription(await link.pc.createAnswer());
  signal(from, transferId, "answer", link.pc.localDescription);
}

function receive(channel: RTCDataChannel, receiver: Receiver, stop: () => void) {
  let meta: Meta | null = null;
  let parts: ArrayBuffer[] = [], got = 0;
  const onText = (text: string) => {
    const msg = JSON.parse(text);
    if (msg.type === "meta" && !meta) {
      if (!receiver.wants(msg.assetId) || !(msg.size <= LIMITS.assetBytes)) return stop();
      meta = { assetId: msg.assetId, size: msg.size, mime: String(msg.mime) };
    } else if (msg.type === "done" && meta) {
      const blob = new Blob(parts, { type: meta.mime });
      parts = [];
      stop();
      receiver.received(meta.assetId, blob);
    }
  };
  channel.onmessage = ({ data }) => {
    if (typeof data === "string") {
      try { onText(data); } catch { stop(); }
      return;
    }
    got += data.byteLength;
    if (!meta || got > meta.size) return stop();        // more than it said, or before saying what it is
    parts.push(data);
  };
}

export function setupPeers(receiver: Receiver) {
  socket.on("asset:signal", async ({ from, transferId, kind, data }) => {
    try {
      const link = links.get(transferId);
      if (kind === "offer") { if (!link) await accept(from, transferId, data, receiver); }
      else if (kind === "answer") { if (link) await describe(link, data); }
      else if (link?.ready) await link.pc.addIceCandidate(data);
      else if (link) link.ice.push(data);
      else keepEarly(transferId, data);
    } catch (err) {
      console.warn("file transfer:", err);
      close(transferId);
    }
  });
}
