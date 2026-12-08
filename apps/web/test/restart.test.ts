// The restart alert's checks and its countdown text (packages/shared/src/restart.ts), and its wording in every language.
import { RESTART_DEFAULT_MESSAGE, cleanRestartAlert, fillRestartMessage, remainingText } from "@criticaltable/shared";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readTable } from "../src/i18n/table";

describe("restart alert", () => {
  it("adds hours and minutes, and keeps the default message as ''", () => {
    expect(cleanRestartAlert({ hours: 1, minutes: 30, message: " Back in %time " })).toEqual({ ms: 90 * 60_000, message: "Back in %time" });
    expect(cleanRestartAlert({ hours: "0", minutes: "5", message: RESTART_DEFAULT_MESSAGE })).toEqual({ ms: 5 * 60_000, message: "" });
    expect(cleanRestartAlert({ minutes: 1 })).toEqual({ ms: 60_000, message: "" });
  });

  it("refuses what isn't a time", () => {
    for (const input of [{}, { hours: 0, minutes: 0 }, { minutes: 60 }, { hours: -1, minutes: 5 }, { hours: 1.5 }, { hours: 49 }, { minutes: "x" }, { minutes: 5, message: "x".repeat(501) }])
      expect(cleanRestartAlert(input)).toHaveProperty("error");
  });

  it("writes the time left", () => {
    expect(remainingText(90 * 60_000)).toBe("1h 30m 00s");
    expect(remainingText(5 * 60_000 + 3000)).toBe("5m 03s");
    expect(remainingText(41_200)).toBe("42s");
    expect(remainingText(-5)).toBe("0s");
    expect(fillRestartMessage("in %time, %time!", 61_000)).toBe("in 1m 01s, 1m 01s!");
  });

  it("has the default message in every language, with its %time", () => {
    const words = readTable(readFileSync(join(__dirname, "../src/i18n/wordings.csv"), "utf8"))["restart.default"]!;
    expect(words.en).toBe(RESTART_DEFAULT_MESSAGE);
    expect(words.pt).toContain("%time");
  });
});
