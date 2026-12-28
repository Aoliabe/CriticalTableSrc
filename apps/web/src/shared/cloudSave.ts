// cloudSave.ts — keeps a copy of a table image/video in the user's own cloud, so the table can load it
// later even when nobody who has it is online. The upload goes straight from the browser to Google
// Drive or OneDrive (the bytes never pass through our server); then the file is added to the user's
// library, and the library id is what the table remembers.

import { musicType } from "@criticaltable/shared";
import { putAsset } from "./assetStore";
import { kindOfFile } from "./library";
import { t, serverText } from "../i18n/i18n";

export type Provider = "google" | "onedrive";
export class CloudError extends Error {}

const linked = new Map<Provider, Promise<boolean>>();
/** Whether the user connected this provider (asked once per page). */
function isLinked(p: Provider) {
  let v = linked.get(p);
  if (!v) {
    v = fetch(`/api/auth/${p}/status`).then(r => (r.ok ? r.json() : { linked: false })).then(d => !!d.linked).catch(() => false);
    linked.set(p, v);
  }
  return v;
}

/** Ask again: an account was linked or unlinked. */
export const forgetClouds = () => linked.clear();

/** Links the account in a window of its own, so the page (a table) stays; true once linked. False when the browser
 *  blocked the window or it was closed without linking. Same in development and production. */
export function linkCloud(p: Provider): Promise<boolean> {
  const w = 520, h = 680;
  const win = window.open(`/api/auth/${p}/start?popup=1`, `link-${p}`,
    `popup,width=${w},height=${h},left=${Math.max(0, screenX + (outerWidth - w) / 2)},top=${Math.max(0, screenY + (outerHeight - h) / 2)}`);
  if (!win) return Promise.resolve(false);
  // once the window is gone, ask the server: the window comes back on the backend's address in development
  // (another origin than the page), so it can't tell us itself
  return new Promise(done => {
    const watch = setInterval(() => {
      if (!win.closed) return;
      clearInterval(watch);
      forgetClouds();
      void isLinked(p).then(done);
    }, 500);
  });
}

async function accessToken(p: Provider) {
  const r = await fetch(`/api/auth/${p}/token`);
  if (!r.ok) throw new CloudError(t("files.renewConnection", { cloud: p === "google" ? "Google Drive" : "OneDrive" }));
  return (await r.json()).access_token as string;
}

/** Which cloud to use: Google Drive if connected, else OneDrive, else none. */
export async function cloudProvider(): Promise<Provider | null> {
  if (!localStorage.getItem("ownerId")) return null;          // guests have no cloud
  if (await isLinked("google")) return "google";
  if (await isLinked("onedrive")) return "onedrive";
  return null;
}

// ------------------------------------------------------------------ Google Drive
let googleFolder: Promise<string> | null = null;
/** The "CriticalTable" folder in the user's Drive (created the first time). */
function driveFolder(token: string) {
  if (!googleFolder) {
    googleFolder = (async () => {
      const q = encodeURIComponent("name = 'CriticalTable' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
      const found = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`,
        { headers: { Authorization: `Bearer ${token}` } });
      const list = found.ok ? (await found.json()).files ?? [] : [];
      if (list[0]?.id) return list[0].id as string;
      const made = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "CriticalTable", mimeType: "application/vnd.google-apps.folder" }),
      });
      if (!made.ok) throw driveError(made.status);
      return (await made.json()).id as string;
    })().catch(e => { googleFolder = null; throw e; });
  }
  return googleFolder;
}

const driveError = (status: number) => new CloudError(status === 403
  ? t("files.driveDidnTAllow")
  : t("files.driveAnswered", { status }));

async function uploadToGoogle(file: File): Promise<string> {
  const token = await accessToken("google");
  const folder = await driveFolder(token);
  // resumable upload: works for any size, in one PUT once the session is open
  const start = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": file.type || "application/octet-stream",
      "X-Upload-Content-Length": String(file.size),
    },
    body: JSON.stringify({ name: file.name, parents: [folder] }),
  });
  if (!start.ok) throw driveError(start.status);
  const session = start.headers.get("Location");
  if (!session) throw new CloudError(t("files.driveNoUpload"));
  const put = await fetch(session, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!put.ok) throw driveError(put.status);
  return (await put.json()).id as string;
}

// ------------------------------------------------------------------ OneDrive
const graph = "https://graph.microsoft.com/v1.0/me/drive/special/approot";   // "Apps/<app name>" folder
const CHUNK = 10 * 327_680;     // upload-session chunks must be multiples of 320 KiB (this is 3.125 MiB)

async function uploadToOneDrive(file: File): Promise<string> {
  const token = await accessToken("onedrive");
  const path = encodeURIComponent(file.name);
  const auth = { Authorization: `Bearer ${token}` };
  if (file.size <= 4 * 1024 * 1024) {
    const r = await fetch(`${graph}:/${path}:/content?@microsoft.graph.conflictBehavior=rename`, {
      method: "PUT", headers: { ...auth, "Content-Type": file.type || "application/octet-stream" }, body: file,
    });
    if (!r.ok) throw new CloudError(`OneDrive answered ${r.status} while saving.`);
    return (await r.json()).id as string;
  }
  // bigger files: an upload session, sent in chunks
  const s = await fetch(`${graph}:/${path}:/createUploadSession`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
  });
  if (!s.ok) throw new CloudError(`OneDrive answered ${s.status} while saving.`);
  const { uploadUrl } = await s.json();
  let last: Response | null = null;
  for (let from = 0; from < file.size; from += CHUNK) {
    const to = Math.min(file.size, from + CHUNK);
    last = await fetch(uploadUrl, {       // no Authorization header here: the URL itself is the permission
      method: "PUT",
      headers: { "Content-Range": `bytes ${from}-${to - 1}/${file.size}` },
      body: file.slice(from, to),
    });
    if (!last.ok && last.status !== 202) throw new CloudError(`OneDrive answered ${last.status} while saving.`);
  }
  return (await last!.json()).id as string;
}

// ------------------------------------------------------------------ public
/**
 * Saves `file` in the user's cloud and adds it to their library. Returns the library id, or null when
 * the user has no cloud connected (or is a guest). Throws CloudError with a readable message on failure.
 */
export async function saveToCloud(file: File): Promise<number | null> {
  const provider = await cloudProvider();
  if (!provider) return null;
  return addToLibrary(file, provider, provider === "google" ? await uploadToGoogle(file) : await uploadToOneDrive(file));
}

/** Into your library, the file kept only in this browser (no cloud linked): the table shares it from here, player to player. */
async function saveToBrowser(file: File, sha: string): Promise<number> {
  const id = await addToLibrary(file, "browser", sha);
  await putAsset(`lib:${id}`, file);
  return id;
}

async function addToLibrary(file: File, provider: Provider | "browser", id: string): Promise<number> {
  const type = file.type === "application/pdf" ? "pdf" : file.type.startsWith("video/") ? "video" : musicType(file) ? "audio"
    : kindOfFile(file) === "json" ? "json" : "image";
  const res = await fetch("/api/media/add", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider, link: id, file_type: type, share_rule: "private", title: file.name,
      file_extension: (file.name.split(".").pop() ?? "").toLowerCase().slice(0, 10),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.asset_id) throw new CloudError(serverText(data.error ?? "") || t("files.savedNotInLibrary"));
  window.dispatchEvent(new CustomEvent("media:added", { detail: data }));
  return Number(data.asset_id);
}

/**
 * Writes `file` over a file you keep in your cloud (library item `link`, at `provider`): the library keeps the same id. Throws
 * CloudError with a readable message on failure.
 */
export async function overwriteInCloud(provider: Provider, link: string, file: File): Promise<void> {
  const token = await accessToken(provider);
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": file.type || "application/octet-stream" };
  if (provider === "google") {
    const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(link)}?uploadType=media&fields=id`,
      { method: "PATCH", headers: auth, body: file });
    if (!r.ok) throw driveError(r.status);
  } else {
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(link)}/content`, { method: "PUT", headers: auth, body: file });
    if (!r.ok) throw new CloudError(`OneDrive answered ${r.status} while saving.`);
  }
}

// ------------------------------------------------------------------ save once
// Files this browser already saved are remembered by their SHA-256 fingerprint, so dropping the same
// picture again reuses the copy in your cloud instead of uploading it twice.
const COPIES = "cloudCopies";
const copies = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(COPIES) || "{}"); } catch { return {}; } };
async function fingerprint(file: Blob) {
  const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
/** Where library item `id` is kept; undefined when it's gone (it may have been deleted since). */
async function keptAt(id: number): Promise<string | undefined> {
  for (let page = 1; page <= 20; page++) {
    const r = await fetch(`/api/media/list?page=${page}&limit=50`);
    if (!r.ok) return undefined;
    const d = await r.json();
    const there = (d.assets ?? []).find((a: { asset_id: number }) => a.asset_id === id);
    if (there) return there.provider ?? "";
    if (page >= (d.totalPages ?? 1)) return undefined;
  }
  return undefined;
}

/** Like saveToCloud, but a file that's already in your cloud (saved from this browser) isn't uploaded again. With no cloud
 *  linked, it's kept in this browser (still in your library); null for guests. `cloudOnly`: a file the server has to read, so
 *  never kept in the browser; null when no cloud is linked. */
export async function saveToCloudOnce(file: File, cloudOnly = false): Promise<number | null> {
  if (!localStorage.getItem("ownerId")) return null;
  const sha = await fingerprint(file);
  const known = copies()[sha];
  const at = known ? await keptAt(known) : undefined;
  if (known && at !== undefined && !(cloudOnly && at === "browser")) return known;
  const id = (await saveToCloud(file)) ?? (cloudOnly ? null : await saveToBrowser(file, sha));
  if (id) {
    try { localStorage.setItem(COPIES, JSON.stringify({ ...copies(), [sha]: id })); } catch { /* fine */ }
    try { await putAsset(`lib:${id}`, file); } catch { /* the browser cache is a bonus */ }
  }
  return id;
}
