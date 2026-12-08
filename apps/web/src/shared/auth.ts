// auth.ts — who is using this browser.

/** The older pages read who they are from here. */
export function rememberUser(id: number, displayName?: string) {
  localStorage.setItem("ownerId", String(id));
  if (displayName) localStorage.setItem("displayName", displayName);
}
