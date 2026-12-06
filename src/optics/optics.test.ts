import { describe, expect, it } from "vitest";
import { sensorById } from "../data/sensors";
import {
  blurDisc,
  circleOfConfusion,
  cropFactor,
  depthOfField,
  diffractionLimit,
  equivalents,
  hyperfocal,
  nearestStop,
} from "./optics";
import { correctShutter, exposureError, colourCast } from "./exposure";

const FF = sensorById("35mm (full frame)");
const APSC = sensorById("APS-C");
const MFT = sensorById("Micro Four Thirds");

describe("circle of confusion and crop", () => {
  it("full frame standard CoC is about 0.029 mm", () => {
    expect(circleOfConfusion(FF, "standard")).toBeCloseTo(0.0288, 4);
  });
  it("crop factors match the usual numbers", () => {
    expect(cropFactor(FF)).toBeCloseTo(1, 5);
    expect(cropFactor(APSC)).toBeCloseTo(1.53, 2);
    expect(cropFactor(MFT)).toBeCloseTo(2.0, 1);
  });
  it("pixel standard uses two pixel pitches", () => {
    // 24 MP full frame: pitch ≈ 6 µm
    expect(circleOfConfusion(FF, "pixel", 24)).toBeCloseTo(0.012, 3);
  });
});

describe("depth of field", () => {
  const c = circleOfConfusion(FF, "standard");

  it("matches published tables: 50mm f/1.8 at 3 m on full frame", () => {
    const d = depthOfField(50, 1.8, c, 3000);
    expect(d.near / 1000).toBeCloseTo(2.83, 2);
    expect(d.far / 1000).toBeCloseTo(3.2, 1);
  });

  it("blur at the near and far limits equals the CoC exactly", () => {
    for (const [f, N, s] of [
      [24, 2.8, 1500],
      [85, 1.4, 2000],
      [200, 4, 10000],
    ]) {
      const d = depthOfField(f, N, c, s);
      expect(blurDisc(f, N, s, d.near)).toBeCloseTo(c, 6);
      expect(blurDisc(f, N, s, d.far)).toBeCloseTo(c, 6);
    }
  });

  it("far limit is infinite at and beyond the hyperfocal distance (no 10 m cap)", () => {
    const H = hyperfocal(24, 8, c);
    const d = depthOfField(24, 8, c, H);
    expect(d.far).toBe(Infinity);
    expect(d.near).toBeCloseTo(H / 2, -1);
    // just before hyperfocal: finite but long, well past 10 m
    const before = depthOfField(24, 8, c, H * 0.9);
    expect(isFinite(before.far)).toBe(true);
    expect(before.far).toBeGreaterThan(10000);
  });

  it("equivalent settings give the same DoF across formats", () => {
    const eq = equivalents(MFT, 25, 1.4); // ≈ 50mm f/2.8 FF
    expect(eq.focal).toBeCloseTo(50, -1);
    const a = depthOfField(25, 1.4, circleOfConfusion(MFT, "standard"), 3000);
    const b = depthOfField(eq.focal, eq.aperture, c, 3000);
    expect(a.total / b.total).toBeCloseTo(1, 1);
  });
});

describe("diffraction and stops", () => {
  it("full frame becomes diffraction limited around f/21", () => {
    expect(diffractionLimit(0.0288)).toBeCloseTo(21.5, 0);
  });
  it("snaps to third stops", () => {
    expect(nearestStop(1.75)).toBe(1.8);
    expect(nearestStop(5.8)).toBe(5.6);
  });
});

describe("exposure", () => {
  it("sunny 16: EV15, f/16, ISO100 needs 1/125", () => {
    expect(1 / correctShutter(15, 16, 100, 0)).toBeCloseTo(128, -1);
  });
  it("a 3-stop ND darkens by 3 stops", () => {
    const t = correctShutter(15, 8, 100, 0);
    expect(exposureError(15, 8, t, 100, 3)).toBeCloseTo(-3, 6);
  });
  it("white balance matching the light gives no cast", () => {
    const g = colourCast(4000, 4000);
    g.forEach((v) => expect(v).toBeCloseTo(1, 6));
  });
});
