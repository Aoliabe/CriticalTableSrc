// accounts.routes.ts — signing up and in, the profile, a forgotten password.
import { Router, type Response } from "express";
import { COOKIE_NAME, REMEMBER_MS, cookieOpts, signToken } from "../../core/auth";
import { bodyOf, requireAuth, route, userOf } from "../../core/http";
import type { AccountService } from "./accounts.service";

/** Logged in until the browser closes, or for 30 days. */
export const logIn = (res: Response, id: number, remember = false) =>
  res.cookie(COOKIE_NAME, signToken(id, remember), remember ? { ...cookieOpts, maxAge: REMEMBER_MS } : cookieOpts);

export function accountRoutes({ accounts }: { accounts: AccountService }) {
  const r = Router();

  r.post("/register", route(async (req, res) => {
    const { id, email, displayName } = await accounts.register(bodyOf(req));
    logIn(res, id);                                      // a new account is logged in right away
    res.json({ user_id: id, email, display_name: displayName });
  }, "Error registering user"));

  r.post("/login", route(async (req, res) => {
    const { email, password, remember } = bodyOf(req);
    const account = await accounts.login(email, password);
    logIn(res, account.id, !!remember);
    res.json({ id: account.id, email: account.email });
  }, "Login internal error"));

  r.post("/logout", (_req, res) => {
    res.clearCookie(COOKIE_NAME, cookieOpts);
    res.json({ ok: true });
  });

  // used by pages to check if someone is logged in
  r.get("/me", requireAuth, route(async (_req, res) => {
    const { id, displayName, email, passwordHash, newsletter, termsAccepted, language } = await accounts.me(userOf(res));
    res.json({ id, displayName, email, hasPassword: !!passwordHash, newsletter, termsAccepted, language });
  }));

  r.post("/language", requireAuth, route(async (req, res) => {
    await accounts.setLanguage(userOf(res), bodyOf(req).lang);
    res.json({ ok: true });
  }, "Internal error saving the language"));

  r.post("/newsletter", requireAuth, route(async (req, res) => {
    await accounts.setNewsletter(userOf(res), bodyOf(req).on);
    res.json({ ok: true });
  }, "Internal error saving the newsletter choice"));

  r.get("/display-name/:id", requireAuth, route(async (req, res) => {
    res.json({ displayName: await accounts.displayName(req.params.id) });
  }));

  r.post("/update-profile", requireAuth, route(async (req, res) => {
    await accounts.update(userOf(res), bodyOf(req));
    res.json({ message: "Profile updated successfully" });
  }, "Internal error updating profile"));

  r.post("/change-password", requireAuth, route(async (req, res) => {
    await accounts.changePassword(userOf(res), bodyOf(req));
    res.clearCookie(COOKIE_NAME, cookieOpts);
    res.json({ ok: true });
  }, "Internal error changing the password"));

  r.post("/support", requireAuth, route(async (req, res) => {
    await accounts.support(userOf(res), bodyOf(req));
    res.json({ message: "Sent. We'll answer at your account's email." });
  }, "Internal error sending the message"));

  r.post("/forgot-password", (req, res) => {
    // the same answer, at the same moment, whether or not the account exists
    res.json({ message: "If that email is registered, a reset link is on its way." });
    accounts.forgot(bodyOf(req).email).catch(err => console.error("forgot-password:", err));
  });

  r.post("/reset-password", route(async (req, res) => {
    const { token, newPassword } = bodyOf(req);
    await accounts.reset(token, newPassword);
    res.json({ message: "Password updated. You can now log in." });
  }, "Internal error resetting password"));

  return r;
}
