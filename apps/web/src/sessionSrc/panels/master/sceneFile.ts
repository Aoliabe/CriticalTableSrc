// sceneFile.ts — a scene kept as a .json: in the master's cloud library when they have one, else downloaded (never kept by us).
import { isSceneFile } from "@criticaltable/shared";
import { saveToCloud } from "../../../shared/cloudSave";
import { toast } from "../../../shared/notice";
import { exportScene, importScene } from "../../store/actions";
import { t as tr } from "../../../i18n/i18n";

export const isSceneJson = (f: File) => /\.json$/i.test(f.name) || f.type === "application/json";

export async function saveScene(map: string, name: string) {
  const scene = await exportScene(map);
  const file = new File([JSON.stringify(scene)], `${name.replace(/[\/:*?"<>|]+/g, " ").trim() || "scene"}.scene.json`, { type: "application/json" });
  if (await saveToCloud(file)) { toast(tr("scene.savedToLibrary")); return; }
  const url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function loadScene(file: File) {
  let data: unknown;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!isSceneFile(data)) throw new Error(tr("scene.notSceneFile"));
  await importScene(data);
}
