// App state: two setups (A and B) plus global preferences. Everything the
// user changes lives here; every number shown is derived from it.

import { CAMERAS, lensesForCamera, maxApertureAt, type Camera, type Lens } from "./data/gear";
import { sensorById, type Sensor } from "./data/sensors";
import { SCENES, SUBJECTS, type SceneId, type SubjectId } from "./data/scenes";
import { circleOfConfusion, type CocStandard } from "./optics/optics";
import type { WbMode } from "./optics/exposure";

export type ExposureMode = "manual" | "aperture" | "autoIso";

export type Setup = {
  cameraId: string; // "" = manual
  lensId: string; // "" = manual
  sensorId: string;
  focal: number; // mm
  aperture: number; // f-number
  subjectId: SubjectId;
  subjectDist: number; // mm
  focusLock: boolean; // focus on the subject
  focusDist: number; // mm, used when focusLock is false
  bgGap: number; // mm between subject and background
  sceneId: SceneId;
  coc: CocStandard;
  megapixels: number;
  blades: number; // 0 = perfectly round
  expMode: ExposureMode;
  shutter: number; // s
  iso: number;
  nd: number; // stops
  lightBoost: number; // EV added to the scene
  wb: WbMode;
  wbK: number;
};

export type Units = "metric" | "imperial";

export type AppState = {
  setups: [Setup, Setup];
  active: 0 | 1;
  units: Units;
  zebra: boolean;
  grid: boolean;
};

export const DEFAULT_SETUP: Setup = {
  cameraId: "",
  lensId: "",
  sensorId: "35mm (full frame)",
  focal: 85,
  aperture: 1.8,
  subjectId: "person",
  subjectDist: 3000,
  focusLock: true,
  focusDist: 3000,
  bgGap: 6000,
  sceneId: "park",
  coc: "standard",
  megapixels: 24,
  blades: 9,
  expMode: "aperture",
  shutter: 1 / 500,
  iso: 100,
  nd: 0,
  lightBoost: 0,
  wb: "auto",
  wbK: 5500,
};

export const DEFAULT_STATE: AppState = {
  setups: [
    DEFAULT_SETUP,
    { ...DEFAULT_SETUP, sensorId: "APS-C", focal: 56, aperture: 1.4 },
  ],
  active: 0,
  units: "metric",
  zebra: false,
  grid: true,
};

export type Action =
  | { type: "patch"; patch: Partial<Setup> }
  | { type: "camera"; id: string }
  | { type: "lens"; id: string }
  | { type: "focal"; value: number }
  | { type: "subject"; id: SubjectId }
  | { type: "scene"; id: SceneId }
  | { type: "active"; index: 0 | 1 }
  | { type: "copyToOther" }
  | { type: "global"; patch: Partial<Omit<AppState, "setups" | "active">> }
  | { type: "replace"; state: AppState }
  | { type: "reset" };

export function findCamera(s: Setup): Camera | undefined {
  return CAMERAS.find((c) => c.id === s.cameraId);
}
export function findLens(s: Setup): Lens | undefined {
  return lensesForCamera(findCamera(s)).find((l) => l.id === s.lensId);
}

/** Focal range and widest aperture allowed by the chosen lens (or the free range). */
export function lensLimits(s: Setup) {
  const lens = findLens(s);
  if (!lens) return { minF: 2, maxF: 800, widest: 0.95, fixedAperture: false, lens };
  return {
    minF: lens.minFocal,
    maxF: lens.maxFocal,
    widest: maxApertureAt(lens, s.focal),
    fixedAperture: !!lens.fixedAperture,
    lens,
  };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Keep focal length and aperture inside what the lens can do. */
function fitToLens(s: Setup): Setup {
  const lim = lensLimits(s);
  const focal = clamp(s.focal, lim.minF, lim.maxF);
  const lens = lim.lens;
  const widest = lens ? maxApertureAt(lens, focal) : 0.95;
  const aperture = lim.fixedAperture ? widest : Math.max(s.aperture, widest);
  return { ...s, focal, aperture };
}

function updateActive(st: AppState, fn: (s: Setup) => Setup): AppState {
  const setups = [...st.setups] as [Setup, Setup];
  setups[st.active] = fn(setups[st.active]);
  return { ...st, setups };
}

export function reducer(st: AppState, a: Action): AppState {
  switch (a.type) {
    case "patch":
      return updateActive(st, (s) => fitToLens({ ...s, ...a.patch }));
    case "camera":
      return updateActive(st, (s) => {
        const cam = CAMERAS.find((c) => c.id === a.id);
        if (!cam) return { ...s, cameraId: "", lensId: "" };
        let next: Setup = { ...s, cameraId: cam.id, lensId: "", sensorId: cam.sensor };
        if (cam.fixedLens) {
          const first = lensesForCamera(cam)[0];
          if (first) next = { ...next, lensId: first.id, sensorId: first.sensor ?? cam.sensor, focal: first.minFocal };
        }
        return fitToLens(next);
      });
    case "lens":
      return updateActive(st, (s) => {
        const lens = lensesForCamera(findCamera(s)).find((l) => l.id === a.id);
        if (!lens) return { ...s, lensId: "" };
        const cam = findCamera(s);
        return fitToLens({ ...s, lensId: lens.id, sensorId: lens.sensor ?? cam?.sensor ?? s.sensorId });
      });
    case "focal":
      return updateActive(st, (s) => fitToLens({ ...s, focal: a.value }));
    case "subject":
      return updateActive(st, (s) => {
        const sub = SUBJECTS.find((x) => x.id === a.id) ?? SUBJECTS[0];
        return { ...s, subjectId: sub.id, subjectDist: sub.defaultDistance, focusDist: sub.defaultDistance };
      });
    case "scene":
      // each scene has a natural background distance
      return updateActive(st, (s) => ({
        ...s,
        sceneId: a.id,
        lightBoost: 0,
        bgGap: a.id === "city" ? 20000 : a.id === "studio" ? 2500 : 6000,
      }));
    case "active":
      return { ...st, active: a.index };
    case "copyToOther": {
      const setups = [...st.setups] as [Setup, Setup];
      setups[st.active === 0 ? 1 : 0] = { ...setups[st.active] };
      return { ...st, setups };
    }
    case "global":
      return { ...st, ...a.patch };
    case "replace":
      return a.state;
    case "reset":
      return DEFAULT_STATE;
  }
}

/** Everything derived from a setup that more than one view needs. */
export function resolve(s: Setup): { sensor: Sensor; coc: number; focus: number; scene: (typeof SCENES)[number] } {
  const sensor = sensorById(s.sensorId);
  return {
    sensor,
    coc: circleOfConfusion(sensor, s.coc, s.megapixels),
    focus: s.focusLock ? s.subjectDist : s.focusDist,
    scene: SCENES.find((x) => x.id === s.sceneId) ?? SCENES[0],
  };
}

// ── Persistence: URL hash (shareable) and localStorage

const KEY = "sadmanoptics:v1";

function sanitize(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<AppState>;
  if (!Array.isArray(r.setups) || r.setups.length !== 2) return null;
  const setups = r.setups.map((s) => ({ ...DEFAULT_SETUP, ...(s as Partial<Setup>) })) as [Setup, Setup];
  return {
    ...DEFAULT_STATE,
    ...r,
    setups,
    active: r.active === 1 ? 1 : 0,
  };
}

export function encodeState(st: AppState) {
  const json = JSON.stringify(st);
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(hash: string): AppState | null {
  try {
    const b64 = hash.replace(/^#?s=/, "").replace(/-/g, "+").replace(/_/g, "/");
    return sanitize(JSON.parse(decodeURIComponent(escape(atob(b64)))));
  } catch {
    return null;
  }
}

export function loadState(): AppState {
  if (location.hash.startsWith("#s=")) {
    const fromUrl = decodeState(location.hash);
    if (fromUrl) return fromUrl;
  }
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return sanitize(JSON.parse(saved)) ?? DEFAULT_STATE;
  } catch {
    /* private mode */
  }
  return DEFAULT_STATE;
}

export function saveState(st: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* ignore */
  }
}

export function shareUrl(st: AppState) {
  return `${location.origin}${location.pathname}#s=${encodeState(st)}`;
}

/** Highest third-stop shutter the exposure maths may pick. */
export const clampShutter = (t: number) => clamp(t, 1 / 8000, 30);
