// fakeGoogle.ts — in place of Google: the code it sends people back with says who they are.
import type { OutsideIdentity, SignIn } from "../../src/features/accounts/signIn";

export const codeFor = (who: Partial<OutsideIdentity> & { id: string }) => Buffer.from(JSON.stringify(who)).toString("base64url");

export const fakeGoogle: SignIn = {
  available: true,
  authorizeUrl: ({ state, nonce, challenge }) => `https://accounts.google.test/?${new URLSearchParams({ state, nonce, challenge })}`,
  async who({ code }) {
    if (code === "broken") throw new Error("invalid_grant");
    return { email: "", verified: true, name: "", ...JSON.parse(Buffer.from(code, "base64url").toString()) };
  },
};
