// providers.ts — what a cloud storage has to be able to do. Supporting a new one is a new file like google.ts or
// onedrive.ts, and one line in app.ts.

export type CloudTokens = { access: string; refresh?: string | null; expiresInSec: number };

export interface CloudProvider {
  readonly name: string;
  /** Where the provider sends people back to (registered with them, so it can't just change). */
  readonly callbackPath: string;
  /** Where people give us permission; `state` comes back with them. */
  authorizeUrl(state: string): string;
  /** The code they come back with, for tokens. */
  exchange(code: string): Promise<CloudTokens>;
  refresh(refreshToken: string): Promise<CloudTokens>;
  /** True if `link` is a file we can use, opened with this access token. */
  check(link: string, accessToken: string): Promise<boolean>;
  /** Asks for the file's contents. */
  open(link: string, accessToken: string): Promise<Response>;
}
