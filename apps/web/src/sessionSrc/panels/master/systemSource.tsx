// systemSource.tsx — where the System sections read and write the rules they edit: a table's (tableSystem.ts: what's played by
// now, saved for everyone), or a draft of the system workshop's, kept in the browser until it's saved as a file. The sections
// themselves know nothing of tables, so they work on both.
import { createContext, useContext, type ReactNode } from "react";
import type { Resource, ResourceDraft, System, TableEffect } from "@criticaltable/shared";
import type { Rollable } from "../../../shared/sheet/types";

export type SystemNow = { system: System; resources: Resource[] };
export type SystemSource = SystemNow & {
  /** the rules as they are this moment, for what runs after waiting on something */
  get: () => SystemNow;
  setSystem: (next: System) => unknown;
  /** what to tell when saved */
  setResources: (list: ResourceDraft[]) => Promise<string>;
  setEffects: (list: TableEffect[]) => Promise<unknown>;
  /** names the rules may pick: those on the sheets the source knows (a table's tokens', the workshop's sample sheet) */
  rollables: (name: (r: Rollable[]) => string[]) => Promise<string[]>;
  numbers: () => Promise<string[]>;
  /** the distance unit an effect's light is measured in */
  unit: string;
  /** a light table: no rolls on targets, no sheets */
  light: boolean;
  /** a table's, saved for everyone at once */
  atTable: boolean;
  /** that table's id */
  session?: string;
};

const Source = createContext<SystemSource | null>(null);

export const SystemProvider = ({ value, children }: { value: SystemSource; children: ReactNode }) => <Source.Provider value={value}>{children}</Source.Provider>;

export function useSystem(): SystemSource {
  const s = useContext(Source);
  if (!s) throw new Error("A System section needs a SystemProvider");
  return s;
}
