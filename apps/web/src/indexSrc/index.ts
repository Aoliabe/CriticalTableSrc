// index.ts — the front page: a video behind each section, playing only while it's seen, and the dots that lead to them. Whoever is
// logged in goes on to their profile.
import { LANGS, getLang, serverText, setLang, t, translateDom, type Lang } from "../i18n/i18n";
import { api } from "../shared/api";
import { watchRestartAlerts } from "../ui/restartAlert";

translateDom();
watchRestartAlerts();
const pick = document.getElementById("language") as HTMLSelectElement;
pick.append(...(Object.keys(LANGS) as Lang[]).map(l => Object.assign(new Option(LANGS[l], l), { lang: l })));
pick.value = getLang();
pick.addEventListener("change", () => setLang(pick.value as Lang));

api.get("/api/me").then(() => location.replace("/profile.html"), () => { /* they log in, or make an account */ });

api.get<{ available: boolean }>("/api/discord/available").then(({ available }) => {
  document.getElementById("withDiscord")!.hidden = !available;
}, () => { /* then not with Discord */ });

// "Try it now": the tutorial, as a guest, without an account (tutorial.routes.ts)
const tryNow = document.getElementById("tryNow") as HTMLButtonElement;
api.get<{ available: boolean }>("/api/tutorial/available").then(({ available }) => { tryNow.hidden = !available; }, () => { /* then not */ });
tryNow.addEventListener("click", async () => {
  tryNow.disabled = true;
  try {
    const r = await api.post<{ session_id: string }>("/api/tutorial/try", { name: t("front.guestName") });
    location.href = `/session.html?id=${encodeURIComponent(r.session_id)}`;
  } catch (err) {
    tryNow.disabled = false;
    alert(err instanceof Error ? serverText(err.message) : String(err));
  }
});

// ------------------------------------------------------------------ what's behind the sections
/** Whatever is in the folder: name -> its address. */
const files = import.meta.glob<string>("../../assets/front/*.{mp4,webm,jpg,png,webp}", { eager: true, query: "?url", import: "default" });
const fileOf = (name: string, endings: string[]) => endings.map(e => files[`../../assets/front/${name}.${e}`]).find(Boolean);
const still = matchMedia("(prefers-reduced-motion: reduce)");

for (const scene of document.querySelectorAll<HTMLElement>("[data-media]")) {
  const name = scene.dataset.media!, video = fileOf(name, ["mp4", "webm"]), picture = fileOf(name, ["jpg", "webp", "png"]);
  if (!video && !picture) continue;                              // until then, its sign
  const media = scene.querySelector(".scene-media")!;
  scene.classList.add("filmed");
  if (!video || still.matches && picture) {
    media.replaceChildren(Object.assign(new Image(), { src: picture!, alt: "", loading: "lazy" }));
    continue;
  }
  const v = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "none", poster: picture ?? "" });
  v.src = video;
  v.tabIndex = -1;
  media.replaceChildren(v);
}

// ------------------------------------------------------------------ what's seen
const scenes = [...document.querySelectorAll<HTMLElement>(".scene")];
const dots = new Map(scenes.map(s => {
  const dot = document.createElement("a"), label = document.createElement("span");
  dot.href = `#${s.id}`;
  label.textContent = s.dataset.name!;
  dot.append(label);
  return [s, dot] as const;
}));
document.querySelector(".dots")!.append(...dots.values());

const watcher = new IntersectionObserver(all => {
  for (const { target, isIntersecting } of all) {
    const scene = target as HTMLElement, video = scene.querySelector("video");
    if (isIntersecting) {
      scene.classList.add("seen");                               // its words come in, once
      for (const [s, dot] of dots) { if (s === scene) dot.setAttribute("aria-current", "true"); else dot.removeAttribute("aria-current"); }
    }
    if (video && isIntersecting && !still.matches) video.play().catch(() => { /* its picture stays */ });
    else video?.pause();
  }
}, { rootMargin: "-45% 0px -45% 0px" });                         // what's in the middle of the window
for (const s of scenes) watcher.observe(s);
