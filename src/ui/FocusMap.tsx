// Blur-versus-distance chart. Shows how big the blur disc is at every
// distance compared with the circle of confusion, with draggable handles
// for focus, subject and background.

import { useRef } from "react";
import { blurDisc } from "../optics/optics";
import type { Setup, Units } from "../state";
import type { Derived } from "../derive";
import { dist } from "../format";

type Props = {
  setup: Setup;
  d: Derived;
  units: Units;
  onChange: (patch: Partial<Setup>) => void;
};

const VW = 1000;
const VH = 270;
const L = 44;
const R = 70; // room for the infinity column
const T = 26;
const B = 40;
const PW = VW - L - R;
const PH = VH - T - B;
const MAXR = 6; // y axis: blur up to 6× the CoC

export default function FocusMap({ setup, d, units, onChange }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<"focus" | "subject" | "bg" | null>(null);

  const macro = setup.subjectId === "flower";
  const xmin = Math.max(setup.focal * 1.15, macro ? 40 : 150);
  const xmax = macro ? 2e5 : 2e6;
  const lx0 = Math.log(xmin);
  const lx1 = Math.log(xmax);
  const X = (mm: number) => L + ((Math.log(Math.min(Math.max(mm, xmin), xmax)) - lx0) / (lx1 - lx0)) * PW;
  const fromX = (px: number) => Math.exp(lx0 + ((px - L) / PW) * (lx1 - lx0));
  const Y = (ratio: number) => T + PH * (1 - Math.min(ratio, MAXR) / MAXR);

  const { focus, coc, dof } = d;
  const ratioAt = (x: number) => blurDisc(setup.focal, setup.aperture, focus, x) / coc;

  // Curve
  const pts: string[] = [];
  for (let i = 0; i <= 240; i++) {
    const x = Math.exp(lx0 + (i / 240) * (lx1 - lx0));
    pts.push(`${(X(x)).toFixed(1)},${Y(ratioAt(x)).toFixed(1)}`);
  }
  const infRatio = ratioAt(Infinity);

  // Ticks
  const ticks =
    units === "metric"
      ? [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((m) => ({ mm: m * 1000, label: m < 1 ? `${m * 100}cm` : `${m}m` }))
      : [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].map((ft) => ({
          mm: ft * 304.8,
          label: ft < 1 ? `${ft * 12}in` : `${ft}ft`,
        }));

  const nearX = X(dof.near);
  const farX = isFinite(dof.far) ? X(dof.far) : L + PW;
  const sharpToInf = !isFinite(dof.far) || dof.far > xmax;

  function point(e: React.PointerEvent) {
    const r = svg.current!.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * VW;
  }

  function onDown(e: React.PointerEvent) {
    const px = point(e);
    const handles: { id: "focus" | "subject" | "bg"; x: number }[] = [
      { id: "focus", x: X(focus) },
      { id: "bg", x: X(d.bgDist) },
    ];
    if (!setup.focusLock) handles.push({ id: "subject", x: X(setup.subjectDist) });
    handles.sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px));
    drag.current = handles[0].id;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    move(px);
  }

  function move(px: number) {
    const mmv = Math.round(fromX(Math.min(Math.max(px, L), L + PW)));
    const kind = drag.current;
    if (kind === "focus") {
      if (setup.focusLock) onChange({ subjectDist: mmv, focusDist: mmv });
      else onChange({ focusDist: mmv });
    } else if (kind === "subject") {
      onChange({ subjectDist: mmv });
    } else if (kind === "bg") {
      onChange({ bgGap: Math.max(100, mmv - setup.subjectDist) });
    }
  }

  return (
    <figure className="card focusmap">
      <figcaption className="card-title">
        Focus map
        <span className="muted"> · blur size vs distance (1× = the sharpness limit). Drag the handles.</span>
      </figcaption>
      <svg
        ref={svg}
        viewBox={`0 0 ${VW} ${VH}`}
        className="focusmap-svg"
        onPointerDown={onDown}
        onPointerMove={(e) => drag.current && move(point(e))}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        role="img"
        aria-label={`Sharp from ${dist(dof.near, units)} to ${dist(dof.far, units)}`}
      >
        <defs>
          <linearGradient id="fm-curve" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f5b942" stopOpacity="0.35" />
            <stop offset="1" stopColor="#f5b942" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* sharp zone */}
        <rect x={nearX} y={T} width={Math.max(1, farX - nearX)} height={PH} className="fm-sharp" />
        {sharpToInf && <rect x={L + PW + 8} y={T} width={R - 16} height={PH} className="fm-sharp" />}

        {/* grid */}
        {ticks
          .filter((t) => t.mm >= xmin && t.mm <= xmax)
          .map((t) => (
            <g key={t.label}>
              <line x1={X(t.mm)} x2={X(t.mm)} y1={T} y2={T + PH} className="fm-grid" />
              <text x={X(t.mm)} y={VH - B + 18} className="fm-tick" textAnchor="middle">
                {t.label}
              </text>
            </g>
          ))}
        {[1, 2, 4, 6].map((r) => (
          <g key={r}>
            <line x1={L} x2={L + PW} y1={Y(r)} y2={Y(r)} className={r === 1 ? "fm-limit" : "fm-grid"} />
            <text x={L - 8} y={Y(r) + 4} className="fm-tick" textAnchor="end">
              {r}×
            </text>
          </g>
        ))}

        {/* curve */}
        <polygon points={`${L},${T + PH} ${pts.join(" ")} ${L + PW},${T + PH}`} fill="url(#fm-curve)" />
        <polyline points={pts.join(" ")} className="fm-curve" />

        {/* infinity column */}
        <line x1={L + PW + 8} x2={L + PW + 8} y1={T} y2={T + PH} className="fm-grid" />
        <text x={L + PW + R / 2 + 4} y={VH - B + 18} className="fm-tick" textAnchor="middle">
          ∞
        </text>
        <line x1={L + PW + 14} x2={VW - 6} y1={Y(infRatio)} y2={Y(infRatio)} className="fm-curve" />
        <text x={L + PW + R / 2 + 4} y={Math.max(T + 12, Y(infRatio) - 6)} className="fm-small" textAnchor="middle">
          {infRatio >= 10 ? Math.round(infRatio) : infRatio.toFixed(1)}×
        </text>

        {/* hyperfocal */}
        {dof.hyperfocal < xmax && (
          <g>
            <line x1={X(dof.hyperfocal)} x2={X(dof.hyperfocal)} y1={T} y2={T + PH} className="fm-hyper" />
            <text x={X(dof.hyperfocal) + 4} y={T + 12} className="fm-small">
              H
            </text>
          </g>
        )}

        {/* background */}
        <g className="fm-handle bg">
          <line x1={X(d.bgDist)} x2={X(d.bgDist)} y1={T} y2={T + PH} />
          <circle cx={X(d.bgDist)} cy={T + PH} r={9} />
          <text x={X(d.bgDist)} y={T - 8} textAnchor="middle">
            BG
          </text>
        </g>

        {/* subject when focus is free */}
        {!setup.focusLock && (
          <g className="fm-handle subject">
            <line x1={X(setup.subjectDist)} x2={X(setup.subjectDist)} y1={T} y2={T + PH} />
            <circle cx={X(setup.subjectDist)} cy={T + PH} r={9} />
            <text x={X(setup.subjectDist)} y={T - 8} textAnchor="middle">
              Subject
            </text>
          </g>
        )}

        {/* focus */}
        <g className="fm-handle focus">
          <line x1={X(focus)} x2={X(focus)} y1={T} y2={T + PH} />
          <circle cx={X(focus)} cy={T + PH} r={11} />
          <text x={X(focus)} y={T - 8} textAnchor="middle">
            {setup.focusLock ? "Subject · focus" : "Focus"}
          </text>
        </g>
      </svg>
    </figure>
  );
}
