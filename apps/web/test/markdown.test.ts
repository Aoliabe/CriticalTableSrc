// A handout's words as markdown: what it becomes, and that nothing in it can run.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown, blocksOf } from "../src/ui/Markdown";

const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }));

describe("a handout's markdown", () => {
  it("has headings, lists, quotes and code", () => {
    expect(blocksOf("# Title\n\n- one\n- two\n  still two\n\n1. first\n\n> said\n\n```\nx < y\n```\n---\nplain\nlines").map(b => b.kind))
      .toEqual(["heading", "list", "list", "quote", "code", "rule", "para"]);
    expect(html("**bold** and *it* and `c`")).toBe("<div><p><strong>bold</strong> and <em>it</em> and <code>c</code></p></div>");
    expect(html("one\ntwo")).toBe("<div><p>one<br/>two</p></div>");
  });
  it("runs nothing, and opens only web links", () => {
    const out = html('<script>alert(1)</script> [x](javascript:alert(1)) [ok](https://x.test/a) ![p](https://x.test/p.png) <img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/<script|<img|href="javascript/);
    expect(out).toContain('<a href="https://x.test/a" target="_blank" rel="noopener noreferrer">ok</a>');
    expect(out).toContain('<a href="https://x.test/p.png" target="_blank" rel="noopener noreferrer">p</a>');
  });
});
