import type { Setup, Units } from "../state";
import type { Derived } from "../derive";
import { deg, dist, fstop, mm, pct, signed } from "../format";
import { formatShutter } from "../optics/exposure";

type Props = { setup: Setup; d: Derived; units: Units; onHyperfocal: () => void };

export default function Readouts({ setup, d, units, onHyperfocal }: Props) {
  const { dof } = d;
  const ff = Math.abs(d.crop - 1) < 0.02;
  const warnings: { tone: "warn" | "info"; text: string }[] = [];
  if (!d.subjectSharp) warnings.push({ tone: "warn", text: "The subject is outside the sharp zone." });
  if (d.diffraction)
    warnings.push({ tone: "warn", text: `Diffraction softening: past ${fstop(d.diffractionAt)} this sensor gets softer, not sharper.` });
  if (d.shake)
    warnings.push({
      tone: "warn",
      text: `Shake risk: ${formatShutter(d.shutter)} is slower than ${formatShutter(d.handheld)} for this lens handheld. Use stabilisation or a tripod.`,
    });
  if (d.evError > 1) warnings.push({ tone: "warn", text: `Overexposed by ${d.evError.toFixed(1)} stops. Stop down, use a faster shutter or add ND.` });
  if (d.evError < -1) warnings.push({ tone: "warn", text: `Underexposed by ${(-d.evError).toFixed(1)} stops.` });

  const stats = [
    { k: "Near limit", v: dist(dof.near, units, true) },
    { k: "Far limit", v: dist(dof.far, units, true) },
    {
      k: "Total depth",
      v: dist(dof.total, units, true),
      sub: isFinite(dof.total) ? `${dist(dof.front, units)} in front · ${dist(dof.behind, units)} behind` : "Sharp to the horizon",
    },
    {
      k: "Hyperfocal",
      v: dist(dof.hyperfocal, units),
      action: { label: "Focus here", fn: onHyperfocal },
    },
    {
      k: "Background blur",
      v: pct(d.bgBlur),
      sub: `of frame width at ∞ · ${pct(d.bgBlurAtBg)} at the background`,
    },
    {
      k: "Framing at subject",
      v: `${dist(d.framed.w, units)} wide`,
      sub: `${deg(d.hfov)} horizontal · ${deg(d.dfov)} diagonal`,
    },
    {
      k: "Full-frame equivalent",
      v: ff ? "Full frame" : `${mm(d.eq.focal)} ${fstop(d.eq.aperture)}`,
      sub: ff ? "No crop" : `Crop ${d.crop.toFixed(2)}× · same view and same blur`,
    },
    {
      k: "Exposure",
      v: `${formatShutter(d.shutter)} · ISO ${d.iso}`,
      sub: `${signed(d.evError)} EV · scene EV ${d.sceneEV.toFixed(0)} · WB ${Math.round(d.wb)}K`,
    },
  ];

  return (
    <section className="readouts" aria-label="Results">
      <div className="stats">
        {stats.map((s) => (
          <div className="stat" key={s.k}>
            <div className="stat-k">{s.k}</div>
            <div className="stat-v">{s.v}</div>
            {s.sub && <div className="stat-sub">{s.sub}</div>}
            {s.action && (
              <button type="button" className="link" onClick={s.action.fn}>
                {s.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      {warnings.length > 0 && (
        <ul className="warnings">
          {warnings.map((w) => (
            <li key={w.text} className={w.tone}>
              {w.text}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        Sharpness limit (CoC) {(d.coc * 1000).toFixed(1)} µm · {setup.coc === "pixel" ? `${setup.megapixels} MP pixel-level` : setup.coc === "fine" ? "large print" : "standard viewing"}
      </p>
    </section>
  );
}
