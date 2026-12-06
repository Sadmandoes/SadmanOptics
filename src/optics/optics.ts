// Pure optics. No UI. All lengths in millimetres unless named otherwise.
//
// Model: thin lens, distances measured from the lens. This is the standard
// model behind every depth-of-field table; real lenses differ slightly
// (focus breathing, pupil magnification), mostly at macro distances.

import { FULL_FRAME_DIAGONAL, type Sensor } from "../data/sensors";

/** Wavelength used for diffraction (green light, mm). */
export const LAMBDA = 0.00055;

export type CocStandard = "standard" | "fine" | "pixel";

export const COC_STANDARDS: { id: CocStandard; label: string; hint: string }[] = [
  { id: "standard", label: "Standard", hint: "Diagonal ÷ 1500. Classic DoF tables, normal viewing." },
  { id: "fine", label: "Large print", hint: "Diagonal ÷ 3000. Big prints or close viewing." },
  { id: "pixel", label: "Pixel-peeping", hint: "2 pixels wide. Sharp at 100% zoom on screen." },
];

export function diagonal(s: Sensor) {
  return Math.hypot(s.w, s.h);
}

export function cropFactor(s: Sensor) {
  return FULL_FRAME_DIAGONAL / diagonal(s);
}

/** Circle of confusion, mm. `megapixels` is only used for the pixel standard. */
export function circleOfConfusion(s: Sensor, standard: CocStandard, megapixels = 24) {
  if (standard === "fine") return diagonal(s) / 3000;
  if (standard === "pixel") {
    const pitch = Math.sqrt((s.w * s.h) / (megapixels * 1e6)); // mm per pixel
    return 2 * pitch;
  }
  return diagonal(s) / 1500;
}

/** Hyperfocal distance. */
export function hyperfocal(f: number, N: number, c: number) {
  return (f * f) / (N * c) + f;
}

export type DofResult = {
  near: number;
  far: number; // Infinity when everything to the horizon is sharp
  total: number; // Infinity when far is Infinity
  front: number; // sharp depth in front of the focus point
  behind: number; // sharp depth behind the focus point
  hyperfocal: number;
};

/** Near and far limits of acceptable sharpness for focus distance `s`. */
export function depthOfField(f: number, N: number, c: number, s: number): DofResult {
  const H = hyperfocal(f, N, c);
  const sf = Math.max(s, f * 1.0001);
  const near = (sf * (H - f)) / (H + sf - 2 * f);
  const far = sf >= H ? Infinity : (sf * (H - f)) / (H - sf);
  return {
    near,
    far,
    total: far - near,
    front: sf - near,
    behind: far - sf,
    hyperfocal: H,
  };
}

/** Defocus blur disc diameter on the sensor (mm) for an object at `x` when focused at `s`. */
export function blurDisc(f: number, N: number, s: number, x: number) {
  if (s <= f) return 0;
  const toInf = (f * f) / (N * (s - f));
  if (!isFinite(x)) return toInf;
  return (toInf * Math.abs(x - s)) / x;
}

/** Diameter of the Airy disc (first dark ring), mm. */
export function airyDisc(N: number) {
  return 2.44 * LAMBDA * N;
}

/** f-number at which the Airy disc grows as large as the circle of confusion. */
export function diffractionLimit(c: number) {
  return c / (2.44 * LAMBDA);
}

/** Overall blur from defocus and diffraction together (root sum of squares). */
export function totalBlur(defocus: number, N: number) {
  const a = airyDisc(N);
  return Math.sqrt(defocus * defocus + a * a);
}

/** Angle of view in degrees across a sensor dimension, focused at infinity. */
export function angleOfView(dimension: number, f: number) {
  return (2 * Math.atan(dimension / (2 * f)) * 180) / Math.PI;
}

/** Image magnification at focus distance s. */
export function magnification(f: number, s: number) {
  return s > f ? f / (s - f) : Infinity;
}

/** Width and height of the scene captured at distance s (mm). */
export function framedArea(sensor: Sensor, f: number, s: number) {
  const m = magnification(f, s);
  return { w: sensor.w / m, h: sensor.h / m };
}

/** Full-frame equivalents: same angle of view and same depth of field / background blur. */
export function equivalents(sensor: Sensor, f: number, N: number) {
  const k = cropFactor(sensor);
  return { focal: f * k, aperture: N * k };
}

/** Background blur at infinity as a percentage of frame width. Good measure of subject isolation. */
export function backgroundBlurPercent(sensor: Sensor, f: number, N: number, s: number) {
  return (blurDisc(f, N, s, Infinity) / sensor.w) * 100;
}

/** Slowest shutter speed (s) for sharp handheld shots, by the 1 / effective focal length rule. */
export function handheldLimit(sensor: Sensor, f: number, stabilisationStops = 0) {
  return Math.pow(2, stabilisationStops) / (f * cropFactor(sensor));
}

// ── Stops

/** Standard third-stop f-numbers. */
export const F_STOPS = [
  0.95, 1, 1.1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11,
  13, 14, 16, 18, 20, 22, 25, 29, 32,
];

export function nearestStop(N: number, list = F_STOPS) {
  return list.reduce((best, v) => (Math.abs(Math.log(v / N)) < Math.abs(Math.log(best / N)) ? v : best));
}
