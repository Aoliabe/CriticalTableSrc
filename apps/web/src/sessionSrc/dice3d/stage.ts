// The 3D dice overlay: a transparent canvas over the table with a physics floor and invisible walls at the screen
// edges (a tray can replace those walls later). The render loop runs only while dice move, so an idle table costs nothing.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { dieDef, type DieKind, type DieTheme, DEFAULT_THEME } from "./shapes";

interface Die { kind: DieKind; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; body: CANNON.Body | null; spin?: THREE.Vector3;
  /** a played roll: where it is each physics step, and the turn that makes it land on its value */
  path?: { p: THREE.Vector3; q: THREE.Quaternion }[]; turn?: THREE.Quaternion }

/** Dice colors from one body color: ink dark or light so it reads, edges a shade darker. */
export function themeOf(color: string): DieTheme {
  const c = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.45;
  const edge = new THREE.Color().setHSL(hsl.h, hsl.s, Math.max(0, hsl.l * 0.6));
  return { body: "#" + c.getHexString(), ink: light ? "#1c1a17" : "#f4e7c6", edge: "#" + edge.getHexString() };
}

const STEP = 1 / 60;
const MAX_STEPS = 60 * 8;
const HOLD_MS = 1200;
const FADE_MS = 400;

const CAMERA_HEIGHT = 30;
const FOV = 35;
const LID = 6;
const MARGIN = 1.2;
const MAX_SECONDS = 10;

export class DiceStage {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 100);
  private world = new CANNON.World({ gravity: new CANNON.Vec3(0, -50, 0), allowSleep: true });
  private walls: CANNON.Body[] = [];
  private dice: Die[] = [];
  private frame = 0;
  private started = 0;
  private last = 0;
  private showcase = false;
  private backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }));
  half = { w: 10, h: 10 };
  onFrame?: () => void;
  /** a played roll has faded away */
  onDone?: () => void;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    host.appendChild(this.canvas);

    this.camera.position.set(0, CAMERA_HEIGHT, 0);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-8, 25, -6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 60 });
    this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // glass dice bend what's behind them: a picture of the table, seen only by the glass (three.js draws what's behind
    // transmissive things into a target first: the backdrop draws there, never on the screen, where the live table shows)
    this.backdrop.rotation.x = -Math.PI / 2;
    this.backdrop.position.y = -0.02;
    this.backdrop.visible = false;
    this.backdrop.onBeforeRender = (r) => { this.backdrop.material.colorWrite = r.getRenderTarget() !== null; };
    this.scene.add(this.backdrop);

    this.world.defaultContactMaterial.friction = 0.3;
    this.world.defaultContactMaterial.restitution = 0.35;
    this.resize();
  }

  /** match the canvas to the host and move the walls to the visible edges of the floor */
  resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    const halfH = CAMERA_HEIGHT * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.half = { w: halfH * this.camera.aspect, h: halfH };
    for (const b of this.walls) this.world.removeBody(b);
    // walls are sized for the lid height: a die up there looks farther out than one on the floor
    const atLid = (CAMERA_HEIGHT - LID) / CAMERA_HEIGHT;
    const W = this.half.w * atLid - MARGIN, H = this.half.h * atLid - MARGIN;
    const plane = (x: number, y: number, z: number, ax: number, ay: number) => {
      const b = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
      b.position.set(x, y, z);
      b.quaternion.setFromEuler(ax, ay, 0);
      this.world.addBody(b);
      return b;
    };
    this.walls = [
      plane(0, 0, 0, -Math.PI / 2, 0), // floor
      plane(0, LID, 0, Math.PI / 2, 0), // lid
      plane(-W, 0, 0, 0, Math.PI / 2),
      plane(W, 0, 0, 0, -Math.PI / 2),
      plane(0, 0, -H, 0, 0),
      plane(0, 0, H, 0, Math.PI),
    ];
    this.render();
  }

  /** for glass: a picture of what's under the overlay now (the table's pictures and canvases), once per throw */
  private behind(on: boolean) {
    const m = this.backdrop.material;
    m.map?.dispose(); m.map = null; this.backdrop.visible = on;
    if (!on) return;
    m.map = new THREE.CanvasTexture(snapshot());
    m.map.colorSpace = THREE.SRGBColorSpace;
    m.needsUpdate = true;
    this.backdrop.scale.set(this.half.w * 2, this.half.h * 2, 1);
  }

  clear() {
    this.playing = false;
    for (const d of this.dice) { this.scene.remove(d.mesh); d.mesh.material.dispose(); if (d.body) this.world.removeBody(d.body); }
    this.dice = [];
  }

  private mesh(kind: DieKind, theme: DieTheme) {
    const def = dieDef(kind, theme);
    const mesh = new THREE.Mesh(def.geometry, def.material.clone());
    mesh.castShadow = true;
    this.scene.add(mesh);
    return { def, mesh };
  }

  /** dice in a row, turning slowly, no physics: for looking at the shapes */
  showShapes(kinds: DieKind[], theme: DieTheme = DEFAULT_THEME) {
    this.clear();
    this.behind(!!(theme.skin && theme.glass));
    this.showcase = true;
    const step = Math.min(3, (this.half.w * 2 - 2) / kinds.length);
    kinds.forEach((kind, i) => {
      const { mesh } = this.mesh(kind, theme);
      mesh.position.set((i - (kinds.length - 1) / 2) * step, 2, 0);
      mesh.scale.setScalar(Math.min(1.3, step / 2.3));
      mesh.rotation.set(0.5, i, 0.3);
      this.dice.push({ kind, mesh, body: null, spin: new THREE.Vector3(0.35, 0.5, 0.15) });
    });
    this.start();
  }

  /** throw dice in from the lower left */
  throw(kinds: DieKind[], theme: DieTheme = DEFAULT_THEME) {
    this.clear();
    this.behind(!!(theme.skin && theme.glass));
    this.showcase = false;
    kinds.forEach((kind, i) => {
      const { def, mesh } = this.mesh(kind, theme);
      const body = new CANNON.Body({ mass: 1, shape: def.shape, linearDamping: 0.1, angularDamping: 0.1 });
      body.sleepSpeedLimit = 0.4;
      body.sleepTimeLimit = 0.4;
      // start in a grid near the lower-left, always inside the box
      const W = this.half.w * 0.7, H = this.half.h * 0.7;
      body.position.set(-W + 1 + (i % 5) * 1.5, 1.5 + (Math.floor(i / 5) % 2) * 2, Math.max(-H, H - 1 - Math.floor(i / 10) * 1.5));
      body.quaternion.setFromEuler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
      body.velocity.set(12 + Math.random() * 6, 1, -(8 + Math.random() * 6));
      body.angularVelocity.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30);
      this.world.addBody(body);
      this.dice.push({ kind, mesh, body });
    });
    this.start();
  }

  /**
   * Throw dice that land on the given values (rolled elsewhere: the server). The throw is worked out first, out of
   * sight; then each die is shown turned onto itself so the wanted face is the one that ends on top. When they've
   * stopped they stay a moment and fade out.
   */
  play(rolls: { kind: DieKind; value: number }[], theme: DieTheme = DEFAULT_THEME) {
    this.throw(rolls.map((r) => r.kind), theme);
    this.stop();
    const live = this.dice.filter((d) => d.body);
    for (const d of live) d.path = [];
    for (let i = 0; i < MAX_STEPS; i++) {
      this.world.step(STEP);
      for (const d of live) d.path!.push({ p: new THREE.Vector3().copy(d.body!.position as unknown as THREE.Vector3), q: new THREE.Quaternion().copy(d.body!.quaternion as unknown as THREE.Quaternion) });
      if (live.every((d) => d.body!.sleepState === CANNON.Body.SLEEPING)) break;
    }
    live.forEach((d, i) => {
      const def = dieDef(d.kind, theme), end = d.path!.at(-1)!.q, want = def.indexOf(rolls[i].value);
      d.turn = want < 0 ? new THREE.Quaternion() : def.turn(def.topIndex(end), want);
      this.world.removeBody(d.body!);
      d.body = null;
    });
    this.playing = true;
    this.start();
  }

  private playing = false;

  /** what each die shows on top now */
  results() {
    return this.dice.map((d) => ({ kind: d.kind, value: dieDef(d.kind).readTop(d.mesh.quaternion) }));
  }

  get moving() { return this.frame !== 0; }

  /** screen position (pixels in the host) of each die, for labels */
  screenSpots() {
    const v = new THREE.Vector3();
    return this.dice.map((d) => {
      v.copy(d.mesh.position).project(this.camera);
      return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight };
    });
  }

  private start() {
    this.started = this.last = performance.now();
    // always a fresh loop: a stale frame id must never block a new throw
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  }

  stop() { cancelAnimationFrame(this.frame); this.frame = 0; }

  private tick = (now: number) => {
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (this.playing) {
      // a frame's timestamp can be a little before start(): never count below zero
      const elapsed = Math.max(0, now - this.started), step = Math.floor(elapsed / 1000 / STEP);
      let longest = 0;
      for (const d of this.dice) {
        const path = d.path;
        if (!path?.length || !d.turn) continue;
        const at = path[Math.min(step, path.length - 1)];
        longest = Math.max(longest, path.length);
        d.mesh.position.copy(at.p);
        d.mesh.quaternion.copy(at.q).multiply(d.turn!);
      }
      const after = elapsed - longest * STEP * 1000 - HOLD_MS;
      if (after > 0) for (const d of this.dice) { d.mesh.material.transparent = true; d.mesh.material.opacity = Math.max(0, 1 - after / FADE_MS); d.mesh.castShadow = after < FADE_MS / 2; }
      this.render();
      this.onFrame?.();
      if (after > FADE_MS) { this.playing = false; this.clear(); this.render(); this.frame = 0; this.onDone?.(); return; }
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (this.showcase) {
      for (const d of this.dice) if (d.spin) { d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt; }
    } else {
      this.world.fixedStep(1 / 60, dt);
      for (const d of this.dice) if (d.body) {
        d.mesh.position.copy(d.body.position as unknown as THREE.Vector3);
        d.mesh.quaternion.copy(d.body.quaternion as unknown as THREE.Quaternion);
      }
    }
    this.render();
    this.onFrame?.();
    const asleep = !this.showcase && this.dice.every((d) => d.body?.sleepState === CANNON.Body.SLEEPING);
    if (asleep || (!this.showcase && now - this.started > MAX_SECONDS * 1000)) { this.frame = 0; this.onFrame?.(); return; }
    this.frame = requestAnimationFrame(this.tick);
  };

  render() { this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.stop();
    this.clear();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

/** The screen under the dice, at half size: the table's background, then its pictures and canvases where they are.
 *  A picture from another site can't be read: then a plain grey, so the glass still looks like glass. */
function snapshot() {
  const k = 0.5, c = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(innerWidth * k)), height: Math.max(1, Math.round(innerHeight * k)) });
  const g = c.getContext("2d")!, plain = () => { g.globalCompositeOperation = "copy"; g.fillStyle = "#3a3a3a"; g.fillRect(0, 0, c.width, c.height); return c; };
  const view = document.getElementById("viewport");
  g.fillStyle = (view && getComputedStyle(view).backgroundColor) || "#202020";
  if (g.fillStyle === "rgba(0, 0, 0, 0)") g.fillStyle = "#202020";
  g.fillRect(0, 0, c.width, c.height);
  for (const el of document.querySelectorAll<HTMLImageElement | HTMLCanvasElement>("#tabletop img, #tabletop canvas, #objects img")) {
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height || (el instanceof HTMLImageElement && !el.complete) || getComputedStyle(el).visibility === "hidden") continue;
    try { g.drawImage(el, b.left * k, b.top * k, b.width * k, b.height * k); } catch { /* not drawable */ }
  }
  try { g.getImageData(0, 0, 1, 1); return c; } catch { return plain(); }
}
