import type { Dispatch } from "react";
import { sensorById } from "../data/sensors";
import { cropFactor, nearestStop } from "../optics/optics";
import type { Action, AppState } from "../state";
import type { Derived } from "../derive";
import { deg, dist, fstop, mm, pct } from "../format";
import { formatShutter } from "../optics/exposure";

type Props = { state: AppState; both: [Derived, Derived]; dispatch: Dispatch<Action> };

export default function Compare({ state, both, dispatch }: Props) {
  const [a, b] = both;
  const [sa, sb] = state.setups;
  const u = state.units;
  const other = state.active === 0 ? 1 : 0;
  const names = ["A", "B"];

  const rows: { k: string; a: string; b: string }[] = [
    { k: "Sensor", a: a.sensor.label.split(" (")[0], b: b.sensor.label.split(" (")[0] },
    { k: "Lens", a: `${mm(sa.focal)} ${fstop(sa.aperture)}`, b: `${mm(sb.focal)} ${fstop(sb.aperture)}` },
    { k: "FF equivalent", a: `${mm(a.eq.focal)} ${fstop(a.eq.aperture)}`, b: `${mm(b.eq.focal)} ${fstop(b.eq.aperture)}` },
    { k: "Subject at", a: dist(sa.subjectDist, u), b: dist(sb.subjectDist, u) },
    { k: "Total depth", a: dist(a.dof.total, u), b: dist(b.dof.total, u) },
    { k: "Near → far", a: `${dist(a.dof.near, u)} → ${dist(a.dof.far, u)}`, b: `${dist(b.dof.near, u)} → ${dist(b.dof.far, u)}` },
    { k: "Background blur", a: pct(a.bgBlur), b: pct(b.bgBlur) },
    { k: "Angle of view", a: deg(a.hfov), b: deg(b.hfov) },
    { k: "Exposure", a: `${formatShutter(a.shutter)} ISO ${a.iso}`, b: `${formatShutter(b.shutter)} ISO ${b.iso}` },
  ];

  function makeEquivalent() {
    // Same framing and same depth of field on the other sensor
    const src = state.setups[state.active];
    const dst = state.setups[other];
    const k = cropFactor(sensorById(src.sensorId)) / cropFactor(sensorById(dst.sensorId));
    dispatch({ type: "active", index: other });
    dispatch({
      type: "patch",
      patch: {
        cameraId: "",
        lensId: "",
        focal: Math.round(src.focal * k * 10) / 10,
        aperture: nearestStop(src.aperture * k),
        subjectId: src.subjectId,
        subjectDist: src.subjectDist,
        focusDist: src.focusDist,
        focusLock: src.focusLock,
        bgGap: src.bgGap,
        sceneId: src.sceneId,
      },
    });
  }

  return (
    <div className="compare">
      <p className="muted">
        Keep two setups and flip between them. Tap A or B at the top to edit one; the preview shows the one you are editing.
      </p>
      <table className="compare-table">
        <thead>
          <tr>
            <th />
            {names.map((n, i) => (
              <th key={n} className={state.active === i ? "on" : ""}>
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}>
              <th scope="row">{r.k}</th>
              <td className={state.active === 0 ? "on" : ""}>{r.a}</td>
              <td className={state.active === 1 ? "on" : ""}>{r.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => dispatch({ type: "copyToOther" })}>
          Copy {names[state.active]} → {names[other]}
        </button>
        <button type="button" className="btn" onClick={makeEquivalent} title="Same view and same depth of field on the other sensor">
          Make {names[other]} equivalent
        </button>
      </div>
    </div>
  );
}
