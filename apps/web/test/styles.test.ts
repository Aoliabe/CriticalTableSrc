// A stylesheet may be read before the page says it's UTF-8, and then typed arrows turn into other letters. Escapes (\25B8) don't.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const STYLES = join(__dirname, "../styles");
const ODD = /[^\t\r\n\x20-\x7e]/g;

test.each(readdirSync(STYLES, { recursive: true }).map(String).filter(f => f.endsWith(".css")))("%s shows only plain characters", file => {
  const rules = readFileSync(join(STYLES, file), "utf8").replace(/\/\*[^]*?\*\//g, "");
  expect(rules.match(ODD) ?? []).toEqual([]);
});
