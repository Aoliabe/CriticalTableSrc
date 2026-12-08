// files.ts — a file someone saved somewhere (their cloud account, or a link), and sending it to a browser.
import type { Response } from "express";

/** Where a saved file is: the bytes stay there until someone needs them. */
export type StoredFile = { owner: number; provider: string; link: string };

/** Sends a file to a browser. `allowPdf`: also PDFs (character sheets, the library's "Open" button). `allowJson`: also JSON
 *  (a master's effects table). `download`: the browser saves it under that name instead of showing it. */
export type SendFile = (res: Response, file: StoredFile, opts?: { allowPdf?: boolean; allowJson?: boolean; download?: string }) => Promise<void>;
