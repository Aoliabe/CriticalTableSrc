// errors.ts — how a service says no. It doesn't know whether a page, a socket or a test asked: http.ts turns the kind
// into a status code and socket.ts into an answer. Any other error is a fault: logged, and never shown to people.
export type Problem =
  | "invalid" | "unauthorized" | "forbidden" | "notFound" | "conflict" | "gone" | "tooLarge" | "unsupported" | "tooMany" | "upstream";

export class Refusal extends Error {
  /** `extra` goes along with the message in an HTTP answer. */
  constructor(readonly problem: Problem, message: string, readonly extra: object = {}) { super(message); }
}

const refuse = (problem: Problem) => (message: string, extra?: object) => new Refusal(problem, message, extra);
export const invalid = refuse("invalid");
export const unauthorized = refuse("unauthorized");
export const forbidden = refuse("forbidden");
export const notFound = refuse("notFound");
export const conflict = refuse("conflict");
export const gone = refuse("gone");
export const tooLarge = refuse("tooLarge");
export const unsupported = refuse("unsupported");
export const tooMany = refuse("tooMany");
export const upstream = refuse("upstream");

/** True for a fault that means "that value is already taken". */
export const isDuplicate = (err: unknown) => (err as { code?: string })?.code === "ER_DUP_ENTRY";
