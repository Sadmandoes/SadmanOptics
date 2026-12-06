import { useEffect, useMemo, useRef, useState } from "react";
import { BokehRenderer, MAX_SAMPLES, apertureSamples } from "../render/bokeh";
import { CanvasPool, afBox, paintScene, type Geometry } from "../render/layers";
import { lensLimits, type Setup } from "../state";
import type { Derived } from "../derive";
import { formatShutter } from "../optics/exposure";
import { fstop, signed } from "../format";

const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const SAMPLES = coarse ? 88 : MAX_SAMPLES;

type Props = { setup: Setup; d: Derived; grid: boolean; zebra: boolean; label: string; focusLabel: string };

export default function Preview({ setup, d, grid, zebra, label, focusLabel }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<BokehRenderer | null>(null);
  const pool = useRef(new CanvasPool());
  const lastKey = useRef("");
  const [size, setSize] = useState({ W: 0, H: 0, cssW: 0 });
  const [error, setError] = useState<string | null>(null);

  const aspect = d.sensor.w / d.sensor.h;

  // Size the canvas to the container, capped for speed
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const cssW = el.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(Math.min(coarse ? 1000 : 1500, cssW * dpr));
      setSize({ W, H: Math.round(W / aspect), cssW });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);

  useEffect(() => {
    if (!canvas.current || renderer.current) return;
    try {
      renderer.current = new BokehRenderer(canvas.current);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const geometry: Geometry | null = useMemo(
    () =>
      size.W
        ? {
            W: size.W,
            H: size.H,
            sensorH: d.sensor.h,
            v: d.imageDistance,
            camH: d.subject.camHeight,
            subjectDist: setup.subjectDist,
            bgGap: setup.bgGap,
            focal: setup.focal,
          }
        : null,
    [size, d.sensor.h, d.imageDistance, d.subject.camHeight, setup.subjectDist, setup.bgGap, setup.focal],
  );

  // Blades only show once the lens is stopped down from wide open
  const widest = Math.max(0.95, lensLimits(setup).widest, setup.cameraId ? 0 : 1.4);
  const shape = Math.max(0, Math.min(1, Math.log2(setup.aperture / widest) / 1.5));
  const offsets = useMemo(() => apertureSamples(setup.blades, SAMPLES, shape), [setup.blades, shape]);

  // Render, coalesced to one frame
  useEffect(() => {
    const r = renderer.current;
    const c = canvas.current;
    if (!r || !c || !geometry) return;
    const id = requestAnimationFrame(() => {
      if (c.width !== geometry.W || c.height !== geometry.H) {
        c.width = geometry.W;
        c.height = geometry.H;
      }
      const key = JSON.stringify([geometry, setup.sceneId, setup.subjectId]);
      if (key !== lastKey.current) {
        r.setLayers(paintScene(pool.current, setup.sceneId, setup.subjectId, geometry));
        lastKey.current = key;
      }
      const N = setup.aperture;
      r.render(
        { f: setup.focal, N, focus: d.focus, sensorH: d.sensor.h, v: d.imageDistance, camH: d.subject.camHeight },
        {
          blades: setup.blades,
          shape,
          offsets,
          count: SAMPLES,
          catEye: Math.max(0, Math.min(1, (2.8 - N) / 2)) * 0.55,
          exposureEV: d.evError,
          cast: d.cast,
          grain: Math.min(0.22, Math.max(0, Math.log2(d.iso / 100)) * 0.016 * Math.sqrt(d.crop)),
          vignette: 0.12 + Math.max(0, Math.min(1, (4 - N) / 3)) * 0.3,
          zebra,
        },
      );
    });
    return () => cancelAnimationFrame(id);
  }, [geometry, offsets, shape, setup.blades, setup.sceneId, setup.subjectId, setup.aperture, setup.focal, d, zebra]);

  const af = geometry ? afBox(setup.subjectId, geometry) : null;
  const s = size.W ? size.cssW / size.W : 1;
  const meter = Math.max(-3, Math.min(3, d.evError));

  return (
    <figure className="preview" aria-label={`Simulated photo, ${label}`}>
      <div
        className="preview-frame"
        ref={wrap}
        style={{ aspectRatio: `${aspect}`, width: `min(100%, calc(var(--max-h, 64vh) * ${aspect}))` }}
      >
        <canvas ref={canvas} className="preview-canvas" />
        {error && <div className="preview-error">{error}</div>}
        <svg className="preview-overlay" viewBox={`0 0 ${size.cssW || 1} ${(size.cssW || 1) / aspect}`} aria-hidden>
          {grid &&
            [1, 2].map((i) => (
              <g key={i} stroke="rgba(255,255,255,.28)" strokeWidth={1}>
                <line x1={(size.cssW * i) / 3} y1={0} x2={(size.cssW * i) / 3} y2="100%" />
                <line x1={0} y1={(size.cssW / aspect) * (i / 3)} x2="100%" y2={(size.cssW / aspect) * (i / 3)} />
              </g>
            ))}
          {af && af.w * s < size.cssW * 0.9 && (
            <g fill="none" stroke={d.subjectSharp ? "#5df08a" : "#ffb02e"} strokeWidth={2}>
              {cornerPath(af.x * s, af.y * s, Math.max(14, af.w * s), Math.max(14, af.h * s))}
            </g>
          )}
        </svg>
        <div className="hud hud-top">
          <span className="hud-tag">{label}</span>
          {setup.nd > 0 && <span className="hud-tag nd">ND {setup.nd} stops</span>}
          {Math.abs(d.evError) >= 0.2 && (
            <span className={`hud-tag ${Math.abs(d.evError) > 2 ? "warn" : ""}`}>{signed(d.evError)} EV</span>
          )}
        </div>
        <div className="hud hud-bottom">
          <span>{formatShutter(d.shutter)}</span>
          <span>{fstop(setup.aperture)}</span>
          <span>ISO {d.iso}</span>
          <span className="meter" aria-label={`Exposure ${signed(d.evError)} EV`}>
            <svg viewBox="-24 -6 48 10" width="72" height="16">
              {[-3, -2, -1, 0, 1, 2, 3].map((v) => (
                <line key={v} x1={v * 7} x2={v * 7} y1={v === 0 ? -5 : -3} y2={0} stroke="#fff" strokeWidth={0.8} />
              ))}
              <line x1={-21} x2={21} y1={0} y2={0} stroke="#fff" strokeWidth={0.6} />
              <path d={`M${meter * 7} 1 l-2.4 3.4 h4.8z`} fill={Math.abs(d.evError) > 2 ? "#ff6b6b" : "#ffd34d"} />
            </svg>
          </span>
          <span className="hud-af">AF {focusLabel}</span>
        </div>
      </div>
    </figure>
  );
}

function cornerPath(x: number, y: number, w: number, h: number) {
  const c = Math.min(w, h) * 0.28;
  return (
    <path
      d={`M${x} ${y + c}V${y}H${x + c} M${x + w - c} ${y}H${x + w}V${y + c} M${x + w} ${y + h - c}V${y + h}H${x + w - c} M${x + c} ${y + h}H${x}V${y + h - c}`}
    />
  );
}
