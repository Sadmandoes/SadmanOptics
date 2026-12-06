// Turns a Setup into every number the app shows. Pure.

import { resolve, type Setup } from "./state";
import { subjectById } from "./data/scenes";
import {
  angleOfView,
  backgroundBlurPercent,
  blurDisc,
  cropFactor,
  depthOfField,
  diffractionLimit,
  equivalents,
  framedArea,
  handheldLimit,
  magnification,
} from "./optics/optics";
import {
  ISOS,
  SHUTTER_SPEEDS,
  colourCast,
  correctIso,
  correctShutter,
  exposureError,
  nearest,
  wbKelvin,
} from "./optics/exposure";

export type Derived = ReturnType<typeof derive>;

export function derive(s: Setup) {
  const { sensor, coc, focus, scene } = resolve(s);
  const f = s.focal;
  const N = s.aperture;
  const dof = depthOfField(f, N, coc, focus);
  const crop = cropFactor(sensor);
  const eq = equivalents(sensor, f, N);
  const subject = subjectById(s.subjectId);

  // Exposure
  const sceneEV = scene.ev + s.lightBoost;
  let shutter = s.shutter;
  let iso = s.iso;
  if (s.expMode === "aperture") {
    shutter = nearest(SHUTTER_SPEEDS, Math.min(30, Math.max(1 / 8000, correctShutter(sceneEV, N, iso, s.nd))));
  } else if (s.expMode === "autoIso") {
    iso = nearest(ISOS, Math.min(51200, Math.max(100, correctIso(sceneEV, N, shutter, s.nd))));
  }
  const evError = exposureError(sceneEV, N, shutter, iso, s.nd);
  const wb = wbKelvin(s.wb, scene.kelvin, s.wbK);
  const cast = colourCast(scene.kelvin, wb);
  const handheld = handheldLimit(sensor, f);

  // Subject sharpness when focus is not on the subject
  const subjectBlur = blurDisc(f, N, focus, s.subjectDist);
  const bgDist = s.subjectDist + s.bgGap;

  return {
    sensor,
    coc,
    focus,
    scene,
    subject,
    dof,
    crop,
    eq,
    hfov: angleOfView(sensor.w, f),
    vfov: angleOfView(sensor.h, f),
    dfov: angleOfView(Math.hypot(sensor.w, sensor.h), f),
    framed: framedArea(sensor, f, s.subjectDist),
    magnification: magnification(f, focus),
    bgBlur: backgroundBlurPercent(sensor, f, N, focus),
    bgDist,
    bgBlurAtBg: (blurDisc(f, N, focus, bgDist) / sensor.w) * 100,
    subjectSharp: subjectBlur <= coc,
    diffractionAt: diffractionLimit(coc),
    diffraction: N > diffractionLimit(coc),
    sceneEV,
    shutter,
    iso,
    evError,
    wb,
    cast,
    handheld,
    shake: shutter > handheld * 1.05,
    imageDistance: focus > f ? (f * focus) / (focus - f) : f,
  };
}
