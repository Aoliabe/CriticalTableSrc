// Dev page (dice3d.html): look at the dice shapes and try throws. Not part of the table.
import { DiceStage } from "./stage";
import { DIE_KINDS, type DieKind } from "./shapes";
import { themeOf } from "./stage";
import { skinImage } from "./skins";

const host = document.getElementById("stage")!;
const bar = document.getElementById("bar")!;
const out = document.getElementById("out")!;
const stage = new DiceStage(host);
let tags: HTMLElement[] = [];
let shapes = false;

function setTags(names: string[]) {
  tags.forEach((t) => t.remove());
  tags = names.map((n) => { const t = document.createElement("div"); t.className = "tag"; t.textContent = n; document.body.appendChild(t); return t; });
}

stage.onFrame = () => {
  if (shapes) stage.screenSpots().forEach((s, i) => { tags[i].style.left = `${s.x}px`; tags[i].style.top = `${s.y + 70}px`; });
  else if (!stage.moving) out.textContent = stage.results().map((r) => `${r.kind}: ${r.value}`).join("   ");
};

function showShapes() { shapes = true; out.textContent = "Shapes"; setTags(DIE_KINDS); stage.showShapes(DIE_KINDS); }
function toss(kinds: DieKind[]) { shapes = false; setTags([]); out.textContent = "rolling…"; stage.throw(kinds); }

function land(want: [DieKind, number][]) {
  shapes = false; setTags([]); out.textContent = "wanted: " + want.map(([k, v]) => `${k}: ${v}`).join("   ");
  stage.play(want.map(([kind, value]) => ({ kind, value })));
  // read just before they fade
  setTimeout(() => { out.textContent += "  |  shows: " + stage.results().map((r) => `${r.kind}: ${r.value}`).join("   "); }, 9000);
}

const buttons: [string, () => void][] = [
  ["Shapes", showShapes],
  ["Throw one of each", () => toss(DIE_KINDS)],
  ["Throw 4d6", () => toss(["d6", "d6", "d6", "d6"])],
  ["Throw 2d20", () => toss(["d20", "d20"])],
  ["Throw d100 + d10", () => toss(["d100", "d10"])],
  ["Land on highest", () => land([["d4", 4], ["d6", 6], ["d8", 8], ["d10", 10], ["d100", 90], ["d12", 12], ["d20", 20]])],
  ["Skin at 70%", () => void skinImage("MareTempestuosa.png").then((img) => {
    shapes = false; setTags([]); out.textContent = "MareTempestuosa.png, 70%";
    if (img) stage.play(DIE_KINDS.map((kind) => ({ kind, value: 1 })), { ...themeOf("#7a1426"), ink: "#f4f1e6", skin: img, skinAlpha: 0.7, skinId: "preview" });
  })],
  ["Land on 1s", () => land([["d4", 1], ["d6", 1], ["d8", 1], ["d10", 1], ["d100", 0], ["d12", 1], ["d20", 1]])],
];
for (const [name, run] of buttons) {
  const b = document.createElement("button");
  b.textContent = name;
  b.onclick = run;
  bar.appendChild(b);
}
(window as unknown as { stage: DiceStage }).stage = stage;
window.addEventListener("resize", () => stage.resize());
showShapes();
