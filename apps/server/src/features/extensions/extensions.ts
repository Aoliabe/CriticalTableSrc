// extensions.ts — small add-ons that listen to the table (core/hooks.ts) and may say things in its chat. Which run: EXTENSIONS
// in apps/server/.env, by name and separated by commas (EXTENSIONS=cheer); none when it's not there.
import type { Hooks } from "../../core/hooks";
import { cheer } from "./cheer";

export type ExtensionNeeds = {
  hooks: Hooks;
  /** says something in a table's chat that nobody wrote */
  announce(sessionId: string, body: string): Promise<void>;
};
export type Extension = (needs: ExtensionNeeds) => void;

export const EXTENSIONS: Record<string, Extension> = { cheer };

/** Starts those named in `list` ("cheer, other"); says which ones it doesn't know. Returns those started. */
export function startExtensions(list: string | undefined, needs: ExtensionNeeds): string[] {
  const started: string[] = [];
  for (const name of (list ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)) {
    const ext = EXTENSIONS[name];
    if (!ext) { console.error(`Extension "${name}" doesn't exist (EXTENSIONS in .env)`); continue; }
    if (started.includes(name)) continue;
    ext(needs);
    started.push(name);
  }
  if (started.length) console.log(`Extensions: ${started.join(", ")}`);
  return started;
}
