// google.ts — asking Google who someone is. Only name and email: it has nothing to do with the files in their Drive.
import { google } from "googleapis";
import type { SignIn } from "./signIn";

export function createGoogleSignIn(env = process.env): SignIn {
  const redirect = env.GOOGLE_LOGIN_REDIRECT ?? "http://localhost:3000/api/google/callback";
  const client = () => new google.auth.OAuth2(env.GOOGLE_CLIENT_ID!, env.GOOGLE_CLIENT_SECRET!, redirect);
  return {
    available: !!env.GOOGLE_CLIENT_ID,
    authorizeUrl: ({ state, nonce, challenge }) => client().generateAuthUrl({
      scope: ["openid", "email", "profile"], prompt: "select_account", state, nonce,
      code_challenge: challenge, code_challenge_method: "S256" as any,
    }),
    async who({ code, nonce, verifier }) {
      const c = client(), { tokens } = await c.getToken({ code, codeVerifier: verifier });
      const t = await c.verifyIdToken({ idToken: tokens.id_token ?? "", audience: env.GOOGLE_CLIENT_ID! }), p = t.getPayload();
      if (!p || p.nonce !== nonce) throw new Error("an answer to another question");
      return { id: p.sub, email: (p.email ?? "").toLowerCase(), verified: p.email_verified === true, name: p.name ?? "" };
    },
  };
}
