// signIn.ts — asking someone else (Google, Discord) who a person is. Only that: it has nothing to do with their files or messages.

export type OutsideIdentity = { id: string; email: string; verified: boolean; name: string };

export interface SignIn {
  /** Where to send them. `state`, `nonce` and `challenge` tie the answer to this attempt. */
  authorizeUrl(a: { state: string; nonce: string; challenge: string }): string;
  /** They're back with a code: who they are. */
  who(a: { code: string; nonce: string; verifier: string }): Promise<OutsideIdentity>;
  /** It's set up on this server. */
  available: boolean;
}

/** The ways in, and the account field that holds the person's id there. */
export const WAYS = { google: { label: "Google", field: "googleId" }, discord: { label: "Discord", field: "discordId" } } as const;
export type Way = keyof typeof WAYS;
