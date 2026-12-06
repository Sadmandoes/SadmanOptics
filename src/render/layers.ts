// Paints the preview scene as separate depth layers on 2D canvases.
// Every object is drawn at its true perspective size for the chosen lens,
// so the WebGL stage only has to blur each layer by its real defocus.
//
// World units: millimetres. y is height above the ground, x is distance from the camera,
// lat is sideways offset (negative = left).

import type { SceneId, SubjectId } from "../data/scenes";

export type Geometry = {
  W: number; // canvas px
  H: number;
  sensorH: number; // mm
  v: number; // lens-to-sensor distance, mm
  camH: number; // camera height, mm
  subjectDist: number; // mm
  bgGap: number; // mm
  focal: number; // mm
};

export type Layer = {
  canvas?: HTMLCanvasElement; // painted surface, blurred by gathering
  points?: Float32Array; // point lights [x, y, radius, r, g, b] in px, drawn as bokeh sprites
  depth: number; // mm (Infinity allowed). Ignored for the ground layer.
  ground?: boolean; // depth comes from the screen row
  emissive?: boolean; // lights: composited additively and kept bright when blurred
  bulbPx?: number; // typical light radius in px, for energy-conserving bokeh
};

// ── helpers

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(c: string): [number, number, number] {
  if (c.startsWith("rgb")) {
    const m = c.match(/\d+/g)!.map(Number);
    return [m[0], m[1], m[2]];
  }
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number) {
  const A = hex(a);
  const B = hex(b);
  const m = A.map((v, i) => Math.round(v + (B[i] - v) * Math.min(1, Math.max(0, t))));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

class View {
  constructor(public g: Geometry) {}
  /** px per mm at distance x. */
  k(x: number) {
    return (this.g.H / this.g.sensorH) * (this.g.v / x);
  }
  px(lat: number, x: number) {
    return this.g.W / 2 + lat * this.k(x);
  }
  py(y: number, x: number) {
    return this.g.H / 2 + (this.g.camH - y) * this.k(x);
  }
  /** Half the frame width in mm at distance x. */
  halfW(x: number) {
    return this.g.W / 2 / this.k(x);
  }
  /** Distance of the ground at screen row y (below the horizon). */
  groundDist(row: number) {
    const off = row - this.g.H / 2;
    return off <= 0 ? Infinity : (this.g.camH * (this.g.H / this.g.sensorH) * this.g.v) / off;
  }
}

/** Stands in for a 2D context and records every arc() + fill() as a point light. */
class PointRecorder {
  pts: number[] = [];
  fillStyle = "#ffffff";
  globalAlpha = 1;
  private pending: [number, number, number] | null = null;
  beginPath() {
    this.pending = null;
  }
  arc(x: number, y: number, r: number) {
    this.pending = [x, y, r];
  }
  fill() {
    if (!this.pending) return;
    const [cr, cg, cb] = hex(this.fillStyle);
    this.pts.push(this.pending[0], this.pending[1], this.pending[2], cr / 255, cg / 255, cb / 255);
    this.pending = null;
  }
  fillRect() {}
}

/** Reuses canvases between frames so slider drags don't allocate. */
export class CanvasPool {
  private items: HTMLCanvasElement[] = [];
  private used = 0;
  reset() {
    this.used = 0;
  }
  get(W: number, H: number) {
    let c = this.items[this.used];
    if (!c) {
      c = document.createElement("canvas");
      this.items.push(c);
    }
    this.used++;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    return { c, ctx };
  }
}

// ── subjects (drawn in mm, origin at the feet, y up = negative)

function drawSubject(ctx: CanvasRenderingContext2D, id: SubjectId, warm: string) {
  if (id === "person") {
    const skin = "#d29a74";
    // legs
    ctx.fillStyle = "#28324a";
    roundRect(ctx, -165, -880, 150, 860, 60);
    roundRect(ctx, 15, -880, 150, 860, 60);
    ctx.fillStyle = "#1b1b1f";
    roundRect(ctx, -185, -60, 180, 60, 25);
    roundRect(ctx, 10, -60, 185, 60, 25);
    // arms behind torso
    ctx.fillStyle = "#8d3a30";
    roundRect(ctx, -300, -1450, 120, 640, 60);
    roundRect(ctx, 180, -1450, 120, 640, 60);
    ctx.fillStyle = skin;
    ellipse(ctx, -240, -790, 55, 75);
    ellipse(ctx, 240, -790, 55, 75);
    // torso
    ctx.fillStyle = "#a2463a";
    ctx.beginPath();
    ctx.moveTo(-230, -1460);
    ctx.quadraticCurveTo(0, -1500, 230, -1460);
    ctx.lineTo(205, -860);
    ctx.quadraticCurveTo(0, -830, -205, -860);
    ctx.closePath();
    ctx.fill();
    // collar / shirt
    ctx.fillStyle = "#e9e1d4";
    ctx.beginPath();
    ctx.moveTo(-70, -1470);
    ctx.lineTo(0, -1330);
    ctx.lineTo(70, -1470);
    ctx.closePath();
    ctx.fill();
    // neck (shadowed under the jaw)
    const neck = ctx.createLinearGradient(0, -1560, 0, -1440);
    neck.addColorStop(0, "#9c6a4c");
    neck.addColorStop(1, skin);
    ctx.fillStyle = neck;
    roundRect(ctx, -52, -1560, 104, 125, 30);
    // ears
    ctx.fillStyle = "#c48a65";
    ellipse(ctx, -90, -1635, 18, 32);
    ellipse(ctx, 90, -1635, 18, 32);
    // head: egg shape, lit from the right
    const face = ctx.createLinearGradient(-90, 0, 90, 0);
    face.addColorStop(0, "#b98060");
    face.addColorStop(0.55, skin);
    face.addColorStop(1, "#e7b38e");
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.moveTo(0, -1765);
    ctx.bezierCurveTo(70, -1765, 92, -1705, 90, -1640);
    ctx.bezierCurveTo(88, -1580, 55, -1530, 0, -1525);
    ctx.bezierCurveTo(-55, -1530, -88, -1580, -90, -1640);
    ctx.bezierCurveTo(-92, -1705, -70, -1765, 0, -1765);
    ctx.fill();
    // hair: short, side-parted
    ctx.fillStyle = "#24170f";
    ctx.beginPath();
    ctx.moveTo(-96, -1630);
    ctx.bezierCurveTo(-110, -1740, -60, -1800, 5, -1795);
    ctx.bezierCurveTo(75, -1792, 108, -1745, 96, -1640);
    ctx.bezierCurveTo(92, -1690, 70, -1712, 30, -1718);
    ctx.bezierCurveTo(-10, -1722, -40, -1705, -60, -1690);
    ctx.bezierCurveTo(-78, -1676, -86, -1655, -96, -1630);
    ctx.fill();
    // brows, eyes (the AF point), nose and mouth
    ctx.fillStyle = "#2a1c13";
    roundRect(ctx, -52, -1672, 36, 7, 3);
    roundRect(ctx, 16, -1672, 36, 7, 3);
    ctx.fillStyle = "#f4efe8";
    ellipse(ctx, -33, -1645, 13, 7);
    ellipse(ctx, 33, -1645, 13, 7);
    ctx.fillStyle = "#2b1d14";
    ellipse(ctx, -31, -1645, 6.5, 6.5);
    ellipse(ctx, 35, -1645, 6.5, 6.5);
    ctx.fillStyle = "rgba(120,70,45,0.35)";
    ctx.beginPath();
    ctx.moveTo(4, -1640);
    ctx.lineTo(-12, -1590);
    ctx.lineTo(8, -1588);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#9c5a48";
    roundRect(ctx, -22, -1565, 44, 8, 4);
    // rim light from behind
    rim(ctx, warm, -320, -1800, 640, 1800);
  } else if (id === "dog") {
    const fur = "#b97a3d";
    ctx.fillStyle = "#9a6330";
    roundRect(ctx, -250, -330, 70, 330, 30);
    roundRect(ctx, 170, -330, 70, 330, 30);
    ctx.fillStyle = fur;
    roundRect(ctx, -180, -330, 70, 330, 30);
    roundRect(ctx, 240, -330, 70, 330, 30);
    ellipse(ctx, 20, -400, 330, 140);
    // tail
    ctx.strokeStyle = fur;
    ctx.lineWidth = 50;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-300, -440);
    ctx.quadraticCurveTo(-420, -560, -380, -640);
    ctx.stroke();
    // neck + head
    ctx.beginPath();
    ctx.moveTo(200, -470);
    ctx.lineTo(330, -600);
    ctx.lineTo(380, -470);
    ctx.lineTo(260, -330);
    ctx.closePath();
    ctx.fill();
    ellipse(ctx, 360, -560, 105, 90);
    ctx.fillStyle = "#c98d52";
    ellipse(ctx, 450, -530, 75, 50);
    ctx.fillStyle = "#1c1410";
    ellipse(ctx, 515, -540, 22, 18);
    ellipse(ctx, 380, -580, 13, 13);
    ctx.fillStyle = "#7a4a22";
    ctx.beginPath();
    ctx.ellipse(300, -560, 40, 95, 0.35, 0, Math.PI * 2);
    ctx.fill();
    rim(ctx, warm, -450, -700, 1000, 700);
  } else {
    // flower
    ctx.strokeStyle = "#3f7a34";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(8, -70, 0, -128);
    ctx.stroke();
    ctx.fillStyle = "#4f8f3f";
    ctx.beginPath();
    ctx.ellipse(-18, -50, 22, 7, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(20, -75, 20, 6, 0.6, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(0, -135);
      ctx.rotate(a);
      ctx.fillStyle = i % 2 ? "#f1d4e2" : "#f7e3ec";
      ctx.beginPath();
      ctx.ellipse(0, -24, 8, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = "#e0a62a";
    ellipse(ctx, 0, -135, 12, 12);
    ctx.fillStyle = "#b9781b";
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 14) * 9;
      ellipse(ctx, Math.cos(a) * r, -135 + Math.sin(a) * r, 1.6, 1.6);
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}
/** Warm back light along the right edge of whatever is already drawn. */
function rim(ctx: CanvasRenderingContext2D, warm: string, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, "rgba(0,0,0,0.18)");
  g.addColorStop(0.55, "rgba(0,0,0,0)");
  g.addColorStop(0.9, warm);
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// ── scenes

export function paintScene(pool: CanvasPool, scene: SceneId, subject: SubjectId, g: Geometry): Layer[] {
  pool.reset();
  const V = new View(g);
  const { W, H } = g;
  const s = g.subjectDist;
  const bg = s + g.bgGap;
  const layers: Layer[] = [];
  const minDepth = g.v * 1.05; // nothing can be closer than this and still be imaged

  const add = (layer: Omit<Layer, "canvas">, paint: (ctx: CanvasRenderingContext2D) => void) => {
    if (!layer.ground && layer.depth < minDepth) return;
    const { c, ctx } = pool.get(W, H);
    paint(ctx);
    layers.push({ ...layer, canvas: c });
  };

  /** A layer of point lights at one depth. */
  const addPoints = (depth: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
    if (depth < minDepth) return;
    const rec = new PointRecorder();
    paint(rec as unknown as CanvasRenderingContext2D);
    layers.push({ depth, emissive: true, points: new Float32Array(rec.pts) });
  };

  const P = PALETTES[scene];

  // Sky and far horizon
  add({ depth: Infinity }, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, H / 2);
    grad.addColorStop(0, P.skyTop);
    grad.addColorStop(1, P.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    if (scene === "park") {
      const sun = ctx.createRadialGradient(W * 0.78, H * 0.42, 0, W * 0.78, H * 0.42, W * 0.5);
      sun.addColorStop(0, "rgba(255,225,170,0.9)");
      sun.addColorStop(1, "rgba(255,225,170,0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, W, H);
      // hills 2 km away
      const d = 2e6;
      ctx.fillStyle = mix(P.hills, P.skyLow, 0.35);
      ctx.beginPath();
      ctx.moveTo(0, H / 2 + 2);
      for (let x = 0; x <= W; x += 4) {
        const lat = (x - W / 2) / V.k(d);
        const h = 60000 + 35000 * Math.sin(lat / 90000) + 18000 * Math.sin(lat / 23000 + 1);
        ctx.lineTo(x, H / 2 - h * V.k(d)); // ridge height above the horizon
      }
      ctx.lineTo(W, H / 2 + 2);
      ctx.fill();
    }
    if (scene === "city") {
      // skyline 1.5 km away
      const d = 1.5e6;
      const r = rng(7);
      ctx.fillStyle = "#0d1222";
      let lat = -V.halfW(d) - 30000;
      while (lat < V.halfW(d) + 30000) {
        const w = 15000 + r() * 30000;
        const h = 30000 + r() * 160000;
        ctx.fillRect(V.px(lat, d), V.py(h, d), w * V.k(d) + 1, H);
        lat += w + 2000;
      }
    }
  });

  // Ground: depth is read per row in the shader
  add({ depth: 0, ground: true }, (ctx) => {
    const r = rng(3);
    for (let row = Math.floor(H / 2); row < H; row++) {
      const x = V.groundDist(row + 0.5);
      if (!isFinite(x)) continue;
      const haze = 1 - Math.exp(-x / P.hazeDist);
      const t = scene === "park" ? (Math.floor(x / 2500) % 2 ? 0 : 1) : Math.min(1, x / 15000);
      const A = hex(P.ground1);
      const B = hex(P.ground2);
      const S = hex(P.skyLow);
      const h = haze * 0.85;
      const c = A.map((v, i) => Math.round((v + (B[i] - v) * t) * (1 - h) + S[i] * h));
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.fillRect(0, row, W, 1);
    }
    // texture: tufts / speckles sized by distance
    const spots = Math.round((W * H) / 900);
    for (let i = 0; i < spots; i++) {
      const row = H / 2 + 1 + Math.pow(r(), 1.6) * (H / 2);
      const x = V.groundDist(row);
      const size = Math.max(0.6, (scene === "park" ? 60 : 25) * V.k(x));
      ctx.fillStyle = r() > 0.5 ? P.speckA : P.speckB;
      ctx.globalAlpha = 0.35 * Math.exp(-x / P.hazeDist);
      ctx.fillRect(r() * W, row, size, size * 0.6);
    }
    ctx.globalAlpha = 1;
    if (scene === "city") {
      // lane markings
      ctx.fillStyle = "rgba(230,230,210,0.45)";
      for (let x = 1500; x < 200000; x *= 1.08) {
        const dash = Math.floor(x / 3000) % 2 === 0;
        if (!dash) continue;
        for (const lat of [-2600, 2600]) {
          const w = 120 * V.k(x);
          ctx.fillRect(V.px(lat, x) - w / 2, V.py(0, x), Math.max(0.5, w), Math.max(0.5, (x * 0.08) * V.k(x) * 0.05));
        }
      }
    }
  });

  if (scene === "park") {
    // second, hazier tree line
    const far = bg + 12000;
    add({ depth: far }, (ctx) => drawTrees(ctx, V, far, 31, P, 0.45));
    add({ depth: bg }, (ctx) => drawTrees(ctx, V, bg, 11, P, 0));
    // string lights halfway to the trees
    const ld = s + g.bgGap * 0.5;
    if (g.bgGap * 0.5 > 400) {
      const bulb = 22;
      addPoints(ld, (ctx) =>
        drawStrings(ctx, V, ld, 2400, 6000, 380, bulb, ["#ffd98a", "#ffcf75", "#fff0c2"]),
      );
    }
  }

  if (scene === "city") {
    add({ depth: bg }, (ctx) => drawBuildings(ctx, V, bg, false));
    add({ depth: bg, emissive: true, bulbPx: Math.max(1, 500 * V.k(bg)) }, (ctx) => drawBuildings(ctx, V, bg, true));
    const ld = s + g.bgGap * 0.45;
    if (g.bgGap * 0.45 > 400) {
      add({ depth: ld }, (ctx) => drawStreet(ctx, V, ld, false));
      addPoints(ld, (ctx) => drawStreet(ctx, V, ld, true));
    }
  }

  if (scene === "studio") {
    add({ depth: bg }, (ctx) => {
      const floorY = V.py(0, bg);
      const grad = ctx.createRadialGradient(W / 2, floorY - 1600 * V.k(bg), 0, W / 2, floorY - 1600 * V.k(bg), 4000 * V.k(bg));
      grad.addColorStop(0, "#7d8c9c");
      grad.addColorStop(1, "#2c333d");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, floorY + 1);
    });
    const ld = s + g.bgGap * 0.6;
    if (g.bgGap * 0.6 > 300) {
      const bulb = 9;
      addPoints(ld, (ctx) => {
        const r = rng(19);
        const half = V.halfW(ld);
        ctx.fillStyle = "#ffe2a3";
        for (let lat = -half; lat < half; lat += 240) {
          const top = 2900 + r() * 200;
          for (let y = top; y > 600 + r() * 600; y -= 160) {
            const wob = Math.sin(y / 300 + lat) * 30;
            const rad = Math.max(0.8, bulb * V.k(ld));
            ctx.beginPath();
            ctx.arc(V.px(lat + wob, ld), V.py(y, ld), rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
    }
  }

  // Subject, on the focus plane by default
  add({ depth: s }, (ctx) => {
    ctx.translate(V.px(0, s), V.py(0, s));
    const k = V.k(s);
    ctx.scale(k, k);
    drawSubject(ctx, subject, P.rim);
  });

  // Foreground leaves at the left edge
  const fd = Math.max(s * 0.35, minDepth * 1.3);
  if (scene === "park" && fd < s * 0.8) {
    add({ depth: fd }, (ctx) => {
      const k = V.k(fd);
      const half = V.halfW(fd);
      const r = rng(5);
      const leaf = Math.min(80, s * 0.03);
      ctx.translate(V.px(-half, fd), V.py(g.camH + 0.12 * g.H / 2 / k, fd));
      ctx.scale(k, k);
      ctx.strokeStyle = "#3a2b1d";
      ctx.lineWidth = leaf * 0.18;
      ctx.beginPath();
      ctx.moveTo(-leaf, leaf * 2);
      ctx.quadraticCurveTo(half * 0.2, -leaf, half * 0.42, leaf * 0.6);
      ctx.stroke();
      for (let i = 0; i < 16; i++) {
        const t = i / 16;
        const x = -leaf + t * (half * 0.42 + leaf);
        const y = leaf * 2 * (1 - t) * (1 - t) - leaf * 2 * t * (1 - t) + leaf * 0.6 * t * t;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((i % 2 ? 1 : -1) * (0.6 + r() * 0.5));
        ctx.fillStyle = i % 3 ? "#3e6e33" : "#5a8c3c";
        ctx.beginPath();
        ctx.ellipse(0, (i % 2 ? 1 : -1) * leaf * 0.55, leaf * 0.28, leaf * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
  }

  return layers;
}

type Palette = {
  skyTop: string;
  skyLow: string;
  hills: string;
  ground1: string;
  ground2: string;
  speckA: string;
  speckB: string;
  hazeDist: number;
  trees: string[];
  sunlit: string;
  trunk: string;
  rim: string;
};

const PALETTES: Record<SceneId, Palette> = {
  park: {
    skyTop: "#6f97c9",
    skyLow: "#f3cf9e",
    hills: "#6f8a86",
    ground1: "#6f8f45",
    ground2: "#7d9c4e",
    speckA: "#4d6b2e",
    speckB: "#a8b66a",
    hazeDist: 400000,
    trees: ["#34572c", "#3f6a33", "#4d7a3a", "#2c4a26"],
    sunlit: "#a7b35a",
    trunk: "#4a3a2a",
    rim: "rgba(255,200,130,1)",
  },
  city: {
    skyTop: "#05070f",
    skyLow: "#2a2236",
    hills: "#0d1222",
    ground1: "#2a2b30",
    ground2: "#141519",
    speckA: "#3c3e46",
    speckB: "#0a0a0c",
    hazeDist: 300000,
    trees: [],
    sunlit: "",
    trunk: "",
    rim: "rgba(255,170,90,1)",
  },
  studio: {
    skyTop: "#20252c",
    skyLow: "#20252c",
    hills: "#20252c",
    ground1: "#59636f",
    ground2: "#2f353d",
    speckA: "#5f6975",
    speckB: "#4a535d",
    hazeDist: 1e9,
    trees: [],
    sunlit: "",
    trunk: "",
    rim: "rgba(255,255,255,1)",
  },
};

function drawTrees(ctx: CanvasRenderingContext2D, V: View, d: number, seed: number, P: Palette, haze: number) {
  const r = rng(seed);
  const half = V.halfW(d) + 4000;
  const k = V.k(d);
  for (let lat = -half - r() * 3000; lat < half; lat += 2600 + r() * 2600) {
    const h = 7000 + r() * 5000;
    const cr = 2000 + r() * 1400;
    const x = V.px(lat, d);
    // trunk
    ctx.fillStyle = mix(P.trunk, P.skyLow, haze);
    ctx.fillRect(x - 160 * k, V.py(h * 0.55, d), 320 * k, h * 0.55 * k + 1);
    // crown: a cluster of blobs, lit from the right
    const cy = h - cr * 0.9;
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2;
      const rr = Math.sqrt(r()) * cr * 0.75;
      const bx = lat + Math.cos(a) * rr;
      const by = cy + Math.sin(a) * rr * 0.9;
      const br = cr * (0.35 + r() * 0.3);
      const lit = Math.max(0, Math.cos(a - 0.6)) * (rr / cr);
      const base = P.trees[Math.floor(r() * P.trees.length)];
      ctx.fillStyle = mix(mix(base, P.sunlit, lit * 0.55), P.skyLow, haze);
      ctx.beginPath();
      ctx.arc(V.px(bx, d), V.py(by, d), br * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // the ground strip in front of the trees, so they don't float
  ctx.fillStyle = mix(P.ground2, P.skyLow, haze + 0.1);
  ctx.fillRect(0, V.py(0, d) - 1, ctx.canvas.width, 120 * k + 2);
}

function drawStrings(
  ctx: CanvasRenderingContext2D,
  V: View,
  d: number,
  height: number,
  span: number,
  spacing: number,
  bulb: number,
  colours: string[],
) {
  const half = V.halfW(d) + span;
  const rad = Math.max(0.9, bulb * V.k(d));
  let i = 0;
  for (let a = -half; a < half; a += span) {
    for (let t = 0; t < span; t += spacing) {
      const u = t / span;
      const y = height - 450 * 4 * u * (1 - u);
      ctx.fillStyle = colours[i++ % colours.length];
      ctx.beginPath();
      ctx.arc(V.px(a + t, d), V.py(y, d), rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBuildings(ctx: CanvasRenderingContext2D, V: View, d: number, lights: boolean) {
  const r = rng(23);
  const half = V.halfW(d) + 15000;
  const k = V.k(d);
  const facades = ["#1d1f29", "#24222a", "#1a2230", "#2a2424"];
  const glow = ["#ffd28a", "#ffe3b0", "#bfe0ff", "#ffc070", "#fff3d8"];
  for (let lat = -half; lat < half; ) {
    const w = 7000 + r() * 9000;
    const h = 12000 + r() * 30000;
    if (!lights) {
      ctx.fillStyle = facades[Math.floor(r() * facades.length)];
      ctx.fillRect(V.px(lat, d), V.py(h, d), w * k + 1, h * k + 1);
    }
    for (let y = 3500; y < h - 1500; y += 3200) {
      for (let x = lat + 1200; x < lat + w - 1400; x += 2600) {
        const on = r() < 0.38;
        const col = glow[Math.floor(r() * glow.length)];
        if (lights === on) {
          ctx.fillStyle = lights ? col : "#11131a";
          ctx.fillRect(V.px(x, d), V.py(y + 1600, d), 1300 * k, 1600 * k);
        }
      }
    }
    lat += w + 600;
  }
}

function drawStreet(ctx: CanvasRenderingContext2D, V: View, d: number, lights: boolean) {
  const r = rng(41);
  const half = V.halfW(d) * 1.1 + 1000;
  const k = V.k(d);
  // keep lights inside the frame, whatever the lens
  const top = V.g.camH + V.g.H / 2 / k;
  const lampY = Math.min(5200, top * 0.88);
  const dot = (lat: number, y: number, rad: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(V.px(lat, d), V.py(y, d), Math.max(0.9, rad * k), 0, Math.PI * 2);
    ctx.fill();
  };
  const step = (min: number, frac: number) => Math.max(min, half * frac);

  for (let lat = -half; lat < half; lat += step(3000, 0.55) * (0.8 + r() * 0.5)) {
    if (!lights) {
      ctx.fillStyle = "#15161b";
      ctx.fillRect(V.px(lat, d) - 60 * k, V.py(lampY, d), 120 * k, lampY * k + 1);
    } else dot(lat, lampY, 160, "#ffb35c");
  }
  if (!lights) return;

  // festoon bulbs strung across the street
  const festoonY = Math.min(3600, top * 0.78);
  for (let lat = -half; lat < half; lat += 320) {
    const u = (((lat % 5000) + 5000) % 5000) / 5000;
    dot(lat, festoonY - 380 * 4 * u * (1 - u), 40, r() < 0.5 ? "#ffd58a" : "#fff1c9");
  }
  // shop windows and signs at many heights
  const neon = ["#ff4fd8", "#41e2ff", "#7dff6a", "#ffd34d", "#ffb070", "#ffffff"];
  for (let i = 0; i < 26; i++) {
    const lat = -half + r() * half * 2;
    const y = 500 + r() * (top * 0.95 - 500);
    dot(lat, y, 70 + r() * 90, neon[Math.floor(r() * neon.length)]);
  }
  // cars: tail lights and headlights
  for (let lat = -half; lat < half; lat += step(1600, 0.4) * (0.7 + r() * 0.8)) {
    const head = r() < 0.4;
    for (const dx of [-700, 700]) dot(lat + dx, 750, head ? 110 : 80, head ? "#f4f6ff" : "#ff2a2a");
  }
}

/** Screen box (px) around the subject's eye / focus point, for the AF overlay. */
export function afBox(subject: SubjectId, g: Geometry) {
  const V = new View(g);
  const k = V.k(g.subjectDist);
  const point =
    subject === "person" ? { lat: 0, y: 1640, w: 260, h: 220 } : subject === "dog" ? { lat: 380, y: 570, w: 300, h: 240 } : { lat: 0, y: 135, w: 90, h: 90 };
  const cx = V.px(point.lat, g.subjectDist);
  const cy = V.py(point.y, g.subjectDist);
  return { x: cx - (point.w * k) / 2, y: cy - (point.h * k) / 2, w: point.w * k, h: point.h * k };
}
