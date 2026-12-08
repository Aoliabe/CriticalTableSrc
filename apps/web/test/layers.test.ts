// Who may know whom, so the parts stay replaceable (see the README).
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const SRC = path.join(__dirname, "../src");
const files = (fs.readdirSync(SRC, { recursive: true }) as string[]).map(f => f.replace(/\\/g, "/")).filter(f => /\.tsx?$/.test(f));

/** What a file uses, types included. */
const imports = (file: string) =>
  [...fs.readFileSync(path.join(SRC, file), "utf8").matchAll(/^import [^;]*?"([^"]+)";/gm)].map(m =>
    m[1]!.startsWith(".") ? path.posix.join(path.posix.dirname(file), m[1]!) : m[1]!);
const breaks = (which: RegExp, forbidden: RegExp) =>
  files.filter(f => which.test(f)).flatMap(f => imports(f).filter(i => forbidden.test(i)).map(i => `${f} uses ${i}`));

const REACT = /^(react|react-dom|zustand)(\/|$)/;

describe("the layers", () => {
  it("finds the files", () => {
    for (const d of ["sessionSrc/engine", "sessionSrc/panels", "sessionSrc/store", "sessionSrc/files", "shared", "ui"])
      expect(files.some(f => f.startsWith(`${d}/`)), d).toBe(true);
  });

  it("the tabletop and the files it needs know no React and no panels", () => {
    expect(breaks(/^sessionSrc\/(engine|files|network)\//, REACT)).toEqual([]);
    expect(breaks(/^sessionSrc\/(engine|files|network)\//, /^(ui|sessionSrc\/panels)\//)).toEqual([]);
    expect(files.filter(f => /^(sessionSrc\/(engine|files|network)|shared)\/.*\.tsx$/.test(f))).toEqual([]);
  });

  it("the store knows neither half", () => {
    expect(breaks(/^sessionSrc\/store\//, /^(ui|sessionSrc\/(engine|panels))\//)).toEqual([]);
    expect(breaks(/^sessionSrc\/store\/(?!useTable)/, /^(react|react-dom|zustand$)/)).toEqual([]);
  });

  it("arithmetic is only arithmetic", () => {
    expect(breaks(/^sessionSrc\/engine\/(view|cells|uvtt|gridLines|ruler\/measure|fog\/snap|tools\/shapes)\.ts$/, /^(?!@criticaltable\/shared$|sessionSrc\/engine\/(cells|ruler\/measure)$)/)).toEqual([]);
  });

  it("shared code knows no page and no React; React pieces know no page", () => {
    expect(breaks(/^shared\//, /^(ui|\w+Src)\/|^react/)).toEqual([]);
    expect(breaks(/^ui\//, /^\w+Src\//)).toEqual([]);
  });

  it("pages don't reach into each other", () => {
    expect(files.filter(f => /^\w+Src\//.test(f)).flatMap(f =>
      imports(f).filter(i => /^\w+Src\//.test(i) && i.split("/")[0] !== f.split("/")[0]).map(i => `${f} uses ${i}`))).toEqual([]);
  });
});
