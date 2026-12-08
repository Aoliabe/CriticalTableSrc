// hooks.ts — what happens at a table, for whoever wants to know (Discord, extensions). Listeners never hold up the table: each
// is called later, and one that fails or throws is only logged.
import type { ChatMessage } from "@criticaltable/shared";

export type TableEvents = {
  /** anything posted to a table's chat, as the players see it (private ones aren't told) */
  chat: { sessionId: string; message: ChatMessage };
  /** a chat message with a roll in it, as the players see it */
  roll: { sessionId: string; message: ChatMessage };
  /** a token's turn began */
  turn: { sessionId: string; token: { id: string; name: string; owner: string } };
};
export type HookName = keyof TableEvents;
type Listener<K extends HookName> = (e: TableEvents[K]) => unknown;

export function createHooks() {
  const listeners: { [K in HookName]: Listener<K>[] } = { chat: [], roll: [], turn: [] };
  return {
    /** Listens to `name`; the result stops it. */
    on<K extends HookName>(name: K, fn: Listener<K>): () => void {
      (listeners[name] as Listener<K>[]).push(fn);
      return () => { listeners[name] = (listeners[name] as Listener<K>[]).filter(f => f !== fn) as never; };
    },
    emit<K extends HookName>(name: K, e: TableEvents[K]) {
      for (const fn of [...listeners[name]] as Listener<K>[])
        queueMicrotask(() => {
          try { void Promise.resolve(fn(e)).catch(err => console.error(`Hook ${name}:`, (err as Error).message)); }
          catch (err) { console.error(`Hook ${name}:`, (err as Error).message); }
        });
    },
  };
}
export type Hooks = ReturnType<typeof createHooks>;
