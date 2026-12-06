// Exposure, white balance and light scenes. Pure functions.

export const SHUTTER_SPEEDS = [
  1 / 8000, 1 / 6400, 1 / 5000, 1 / 4000, 1 / 3200, 1 / 2500, 1 / 2000, 1 / 1600, 1 / 1250, 1 / 1000,
  1 / 800, 1 / 640, 1 / 500, 1 / 400, 1 / 320, 1 / 250, 1 / 200, 1 / 160, 1 / 125, 1 / 100, 1 / 80,
  1 / 60, 1 / 50, 1 / 40, 1 / 30, 1 / 25, 1 / 20, 1 / 15, 1 / 13, 1 / 10, 1 / 8, 1 / 6, 1 / 5, 1 / 4,
  0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5, 3.2, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30,
];

export const ISOS = [
  50, 64, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200,
  4000, 5000, 6400, 8000, 10000, 12800, 16000, 20000, 25600, 51200,
];

export const ND_FILTERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 13, 15, 16]; // stops
export const ndLabel = (stops: number) =>
  stops === 0 ? "None" : `ND${Math.round(Math.pow(2, stops))} · ${stops} stop${stops > 1 ? "s" : ""}`;

export function formatShutter(t: number) {
  if (t >= 0.3) return `${Math.round(t * 10) / 10}s`;
  return `1/${Math.round(1 / t)}`;
}

/** EV (at ISO 100) that camera settings are set up for. */
export function settingsEV(N: number, t: number, iso: number) {
  return Math.log2((N * N) / t) - Math.log2(iso / 100);
}

/** Positive = overexposed by that many stops. */
export function exposureError(sceneEV: number, N: number, t: number, iso: number, ndStops: number) {
  return sceneEV - ndStops - settingsEV(N, t, iso);
}

/** Shutter time for a correct exposure. */
export function correctShutter(sceneEV: number, N: number, iso: number, ndStops: number) {
  return (N * N) / Math.pow(2, sceneEV - ndStops + Math.log2(iso / 100));
}

/** ISO for a correct exposure. */
export function correctIso(sceneEV: number, N: number, t: number, ndStops: number) {
  return 100 * Math.pow(2, settingsEV(N, t, 100) - (sceneEV - ndStops));
}

export function nearest(list: number[], v: number) {
  return list.reduce((best, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(best / v)) ? x : best));
}

// ── Colour

export type WbMode = "auto" | "daylight" | "cloudy" | "shade" | "tungsten" | "fluorescent" | "kelvin";
export const WB_PRESETS: { id: WbMode; label: string; k?: number }[] = [
  { id: "auto", label: "Auto" },
  { id: "daylight", label: "Daylight", k: 5500 },
  { id: "cloudy", label: "Cloudy", k: 6500 },
  { id: "shade", label: "Shade", k: 7500 },
  { id: "tungsten", label: "Tungsten", k: 3200 },
  { id: "fluorescent", label: "Fluorescent", k: 4000 },
  { id: "kelvin", label: "Kelvin" },
];

export function wbKelvin(mode: WbMode, lightK: number, manualK: number) {
  if (mode === "kelvin") return manualK;
  if (mode === "auto") return 5200 + (lightK - 5200) * 0.8; // AWB leaves a little of the mood
  return WB_PRESETS.find((p) => p.id === mode)?.k ?? 5500;
}

/** Approximate RGB (0..255) of a black body at temperature k (Tanner Helland fit). */
export function kelvinToRgb(k: number): [number, number, number] {
  const t = k / 100;
  const c = (v: number) => Math.min(255, Math.max(0, v));
  const r = t <= 66 ? 255 : c(329.698727446 * Math.pow(t - 60, -0.1332047592));
  const g = t <= 66 ? c(99.4708025861 * Math.log(t) - 161.1195681661) : c(288.1221695283 * Math.pow(t - 60, -0.0755148492));
  const b = t >= 66 ? 255 : t <= 19 ? 0 : c(138.5177312231 * Math.log(t - 10) - 305.0447927307);
  return [r, g, b];
}

/** Per-channel gain for light of lightK shot with white balance wbK, normalised to keep brightness. */
export function colourCast(lightK: number, wbK: number): [number, number, number] {
  const a = kelvinToRgb(lightK);
  const b = kelvinToRgb(wbK);
  const m = [0, 1, 2].map((i) => (a[i] + 1) / (b[i] + 1));
  const lum = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
  return [m[0] / lum, m[1] / lum, m[2] / lum];
}
