import { useStore } from "zustand";
import { table, type TableState } from "./tableStore";

/** A piece of the table, in a React panel: shown again whenever that piece changes. */
export const useTable = <T>(pick: (s: TableState) => T): T => useStore(table, pick);

/** A light table: panels show less. */
export const useLight = () => useTable(s => s.mode === "light");
