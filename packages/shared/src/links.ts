// Links people paste: the file a page about it stands for.

/**
 * A file on a public GitHub repo, as its raw bytes: github.com/<o>/<r>/blob/<branch>/<path> (or /raw/) becomes
 * raw.githubusercontent.com/<o>/<r>/<branch>/<path>. Any other link stays as it is. Private repos would need a login.
 */
export function rawLink(link: string): string {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)\/(?:blob|raw)\/([^?#]+?)(?:[?#].*)?$/i.exec(link.trim());
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}` : link.trim();
}

/** A markdown file, by its name or link. */
export const isMarkdown = (nameOrLink: string) => /\.(md|markdown)$/i.test(nameOrLink.split(/[?#]/)[0]!);
