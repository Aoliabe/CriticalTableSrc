// Which links and files the library takes, and what a picture dragged from a web page links to.
import { describe, expect, it } from "vitest";
import { getFileExtension, isPicture, withType } from "../src/shared/filetype";
import { kindOfLink } from "../src/shared/library";
import { droppedLink } from "../src/shared/dropped";

describe("file endings", () => {
  it.each([
    ["notes.txt", "txt"], ["sheet.JSON", "json"], ["https://x.test/a/pic.webp?w=200#top", "webp"],
    ["https://blogger.googleusercontent.com/img/b/abc/s1600/Mariposa.png", "png"], ["https://x.test/img=s1600", null], ["movie.mov", null],
  ])("%s → %s", (name, ext) => expect(getFileExtension(name)).toBe(ext));

  it("knows a link's kind by its ending", () => {
    expect(kindOfLink("https://x.test/notes.txt")).toBe("json");
    expect(kindOfLink("https://x.test/pic.webp?x=1")).toBe("image");
  });
});

describe("a picture the browser gave no type", () => {
  const webp = [..."RIFF\0\0\0\0WEBPVP8 "].map(c => c.charCodeAt(0)), file = (name: string, type = "", bytes = webp) => new File([new Uint8Array(bytes)], name, { type });
  it("is told by its contents, with an ending", async () => {
    for (const [f, name] of [[file("a.webp"), "a.webp"], [file("a", "application/octet-stream"), "a.webp"]] as const) {
      const out = await withType(f);
      expect([out.type, out.name, out.size, isPicture(out)]).toEqual(["image/webp", name, f.size, true]);
    }
  });
  it("anything else stays as it was", async () => {
    for (const f of [file("a.png", "image/png"), file("map.uvtt", "", [123, 34]), file("empty", "", [])]) expect(await withType(f)).toBe(f);
  });
});

describe("dragged from a page", () => {
  const dt = (data: Record<string, string>) => ({ getData: (k: string) => data[k] ?? "" });
  it("takes the picture's address, not the link around it", () => {
    expect(droppedLink(dt({ "text/html": '<a href="https://site.test/page"><img alt="" src="https://cdn.test/a.png?x=1&amp;y=2"></a>', "text/uri-list": "https://site.test/page" })))
      .toBe("https://cdn.test/a.png?x=1&y=2");
  });
  it("falls back to the link, https only", () => {
    expect(droppedLink(dt({ "text/uri-list": "# comment\nhttps://cdn.test/b.jpg" }))).toBe("https://cdn.test/b.jpg");
    expect(droppedLink(dt({ "text/uri-list": "http://cdn.test/b.jpg" }))).toBeNull();
    expect(droppedLink(dt({}))).toBeNull();
  });
});

describe("GitHub and markdown links", () => {
  it("take a public repo's file as its raw bytes", async () => {
    const { rawLink, isMarkdown } = await import("@criticaltable/shared");
    expect(rawLink("https://github.com/me/rules/blob/main/docs/Monsters%20A.md")).toBe("https://raw.githubusercontent.com/me/rules/main/docs/Monsters%20A.md");
    expect(rawLink(" github.com/me/rules/raw/v2/map.png?raw=true ")).toBe("https://raw.githubusercontent.com/me/rules/v2/map.png");
    expect(rawLink("https://github.com/me/rules")).toBe("https://github.com/me/rules");
    expect([isMarkdown("a/READ.ME.md?x=1"), isMarkdown("notes.markdown"), isMarkdown("notes.mdx")]).toEqual([true, true, false]);
  });
  it("are named by their file, not their address", async () => {
    const { titleOfLink } = await import("../src/shared/library");
    expect(titleOfLink("https://blogger.googleusercontent.com/img/b/R29v/s1600/Mariposa.png")).toBe("Mariposa.png");
    expect(titleOfLink("https://x.test/a/Old%20Map.jpg?w=2")).toBe("Old Map.jpg");
  });
});
