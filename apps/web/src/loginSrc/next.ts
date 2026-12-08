// next.ts — where to go after logging in.
const TABLE = /^\/session\.html\?id=[0-9a-fA-F-]{36}(&invite=[\w-]{16,64})?$/;

/** Back to the table someone came from (optionally via an invite link), or to the profile: never anywhere else. */
export function nextPage(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  return TABLE.test(next) ? next : "profile.html";
}
