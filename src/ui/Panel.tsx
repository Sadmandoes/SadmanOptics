import type { Dispatch } from "react";
import { BRANDS, CAMERAS, lensesForCamera } from "../data/gear";
import { SENSORS } from "../data/sensors";
import { SCENES, SUBJECTS, type SceneId, type SubjectId } from "../data/scenes";
import { COC_STANDARDS, F_STOPS, nearestStop, type CocStandard } from "../optics/optics";
import { ISOS, ND_FILTERS, SHUTTER_SPEEDS, WB_PRESETS, formatShutter, ndLabel, type WbMode } from "../optics/exposure";
import { findCamera, lensLimits, type Action, type AppState, type ExposureMode, type Setup } from "../state";
import type { Derived } from "../derive";
import { dist, fstop, mm, signed } from "../format";
import { Section, Segmented, Select, Slider, Toggle } from "./controls";
import Compare from "./Compare";

export type Tab = "lens" | "scene" | "light" | "look" | "compare";
export const TABS: { id: Tab; label: string }[] = [
  { id: "lens", label: "Lens" },
  { id: "scene", label: "Scene" },
  { id: "light", label: "Light" },
  { id: "look", label: "Look" },
  { id: "compare", label: "A / B" },
];

type Props = {
  state: AppState;
  setup: Setup;
  d: Derived;
  derivedBoth: [Derived, Derived];
  dispatch: Dispatch<Action>;
  tab: Tab;
};

export default function Panel({ state, setup, d, derivedBoth, dispatch, tab }: Props) {
  const patch = (p: Partial<Setup>) => dispatch({ type: "patch", patch: p });
  const units = state.units;
  const cam = findCamera(setup);
  const lim = lensLimits(setup);
  const lenses = lensesForCamera(cam);
  const makers = [...new Set(lenses.map((l) => l.maker))];
  const prime = lim.minF === lim.maxF;
  const widest = Math.max(lim.widest, 0.95);
  const stops = [widest, ...F_STOPS.filter((v) => v > widest * 1.03)];
  const macro = setup.subjectId === "flower";
  const minDist = Math.max(setup.focal * 1.25, macro ? 50 : 300);
  const maxDist = macro ? 3000 : 200000;

  return (
    <div className="panel">
      <Section id="lens" title="Camera & lens" active={tab === "lens"}>
        <Select label="Camera" value={setup.cameraId} onChange={(id) => dispatch({ type: "camera", id })}>
          <option value="">Any camera (choose sensor)</option>
          {BRANDS.map((b) => (
            <optgroup key={b} label={b}>
              {CAMERAS.filter((c) => c.brand === b).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.brand} {c.model}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        {cam ? (
          <Select label="Lens" value={setup.lensId} onChange={(id) => dispatch({ type: "lens", id })}>
            {!cam.fixedLens && <option value="">Any lens (free focal length)</option>}
            {makers.map((m) => (
              <optgroup key={m} label={m}>
                {lenses
                  .filter((l) => l.maker === m)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        ) : (
          <Select label="Sensor" value={setup.sensorId} onChange={(sensorId) => patch({ sensorId })}>
            {SENSORS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        )}
        <Slider
          kind="log"
          label="Focal length"
          min={prime ? lim.minF : lim.minF}
          max={prime ? lim.minF * 1.0001 : lim.maxF}
          value={setup.focal}
          disabled={prime}
          display={`${mm(setup.focal)}${Math.abs(d.crop - 1) > 0.02 ? `  (${mm(d.eq.focal)} FF)` : ""}`}
          onChange={(v) => dispatch({ type: "focal", value: Math.round(v * 10) / 10 })}
        />
        <div className="chips">
          {[14, 24, 35, 50, 85, 135, 200]
            .filter((f) => f >= lim.minF && f <= lim.maxF && !prime)
            .map((f) => (
              <button key={f} type="button" className={`chip ${Math.round(setup.focal) === f ? "on" : ""}`} onClick={() => dispatch({ type: "focal", value: f })}>
                {f}
              </button>
            ))}
        </div>
        <Slider
          kind="list"
          label="Aperture"
          values={stops}
          value={setup.aperture}
          disabled={lim.fixedAperture}
          display={`${fstop(setup.aperture)}${Math.abs(d.crop - 1) > 0.02 ? `  (${fstop(d.eq.aperture)} FF)` : ""}`}
          onChange={(v) => patch({ aperture: v })}
          hint={lim.fixedAperture ? "This lens has a fixed aperture." : undefined}
        />
        <Slider
          kind="linear"
          label="Aperture blades"
          min={4}
          max={16}
          step={1}
          value={setup.blades === 0 ? 16 : setup.blades}
          display={setup.blades === 0 ? "Round" : `${setup.blades} blades`}
          onChange={(v) => patch({ blades: v >= 16 ? 0 : v })}
          hint="Shapes the bokeh. Few straight blades give polygons; round gives smooth balls."
        />
      </Section>

      <Section id="scene" title="Subject & scene" active={tab === "scene"}>
        <Segmented<SubjectId>
          label="Subject"
          value={setup.subjectId}
          options={SUBJECTS.map((s) => ({ value: s.id, label: s.label }))}
          onChange={(id) => dispatch({ type: "subject", id })}
        />
        <Slider
          kind="log"
          label="Subject distance"
          min={minDist}
          max={maxDist}
          value={setup.subjectDist}
          display={dist(setup.subjectDist, units, true)}
          onChange={(v) => patch(setup.focusLock ? { subjectDist: Math.round(v), focusDist: Math.round(v) } : { subjectDist: Math.round(v) })}
        />
        <Toggle
          label="Focus on the subject"
          checked={setup.focusLock}
          onChange={(focusLock) => patch({ focusLock, focusDist: setup.subjectDist })}
          hint={setup.focusLock ? undefined : "Focus freely, for example on the hyperfocal distance or to miss focus on purpose."}
        />
        {!setup.focusLock && (
          <Slider
            kind="log"
            label="Focus distance"
            min={minDist}
            max={maxDist * 5}
            value={setup.focusDist}
            display={dist(setup.focusDist, units, true)}
            onChange={(v) => patch({ focusDist: Math.round(v) })}
          />
        )}
        <Slider
          kind="log"
          label="Background behind subject"
          min={100}
          max={100000}
          value={setup.bgGap}
          display={dist(setup.bgGap, units)}
          onChange={(v) => patch({ bgGap: Math.round(v) })}
          hint="Move the background away for more blur. This is often stronger than opening the aperture."
        />
        <Segmented<SceneId>
          label="Scene"
          value={setup.sceneId}
          options={SCENES.map((s) => ({ value: s.id, label: s.label, title: s.hint }))}
          onChange={(id) => dispatch({ type: "scene", id })}
        />
      </Section>

      <Section id="light" title="Light & exposure" active={tab === "light"}>
        <Segmented<ExposureMode>
          label="Mode"
          value={setup.expMode}
          options={[
            { value: "aperture", label: "Aperture priority", title: "You pick aperture and ISO; the camera picks the shutter" },
            { value: "autoIso", label: "Manual + Auto ISO", title: "You pick aperture and shutter; the camera picks ISO" },
            { value: "manual", label: "Manual", title: "You pick everything" },
          ]}
          onChange={(expMode) => patch({ expMode, shutter: d.shutter, iso: d.iso })}
        />
        <Slider
          kind="list"
          label="Shutter speed"
          values={SHUTTER_SPEEDS}
          value={d.shutter}
          disabled={setup.expMode === "aperture"}
          display={`${formatShutter(d.shutter)}${setup.expMode === "aperture" ? " · auto" : ""}`}
          onChange={(shutter) => patch({ shutter })}
        />
        <Slider
          kind="list"
          label="ISO"
          values={ISOS}
          value={d.iso}
          disabled={setup.expMode === "autoIso"}
          display={`${d.iso}${setup.expMode === "autoIso" ? " · auto" : ""}`}
          onChange={(iso) => patch({ iso })}
        />
        <Select label="ND filter" value={String(setup.nd)} onChange={(v) => patch({ nd: Number(v) })}>
          {ND_FILTERS.map((n) => (
            <option key={n} value={n}>
              {ndLabel(n)}
            </option>
          ))}
        </Select>
        <button
          type="button"
          className="btn"
          onClick={() => {
            // smallest ND that lets this aperture work at the camera's fastest shutter
            const need = d.sceneEV - Math.log2((setup.aperture * setup.aperture) / (1 / 8000)) + Math.log2(d.iso / 100) - 0;
            const nd = ND_FILTERS.find((n) => n >= need - 0.2) ?? ND_FILTERS[ND_FILTERS.length - 1];
            patch({ nd: Math.max(0, need > 0 ? nd : 0) });
          }}
        >
          Pick ND for this aperture
        </button>
        <Slider
          kind="linear"
          label="Scene brightness"
          min={-4}
          max={4}
          step={0.5}
          value={setup.lightBoost}
          display={`${signed(setup.lightBoost)} EV`}
          onChange={(lightBoost) => patch({ lightBoost })}
        />
        <Select label="White balance" value={setup.wb} onChange={(wb) => patch({ wb: wb as WbMode })}>
          {WB_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
              {p.k ? ` (${p.k}K)` : ""}
            </option>
          ))}
        </Select>
        {setup.wb === "kelvin" && (
          <Slider kind="linear" label="Kelvin" min={2500} max={10000} step={100} value={setup.wbK} display={`${setup.wbK}K`} onChange={(wbK) => patch({ wbK })} />
        )}
      </Section>

      <Section id="look" title="Sharpness & display" active={tab === "look"}>
        <Segmented<CocStandard>
          label="What counts as sharp"
          value={setup.coc}
          options={COC_STANDARDS.map((c) => ({ value: c.id, label: c.label, title: c.hint }))}
          onChange={(coc) => patch({ coc })}
          hint={COC_STANDARDS.find((c) => c.id === setup.coc)?.hint}
        />
        {setup.coc === "pixel" && (
          <Slider kind="linear" label="Sensor resolution" min={8} max={102} step={1} value={setup.megapixels} display={`${setup.megapixels} MP`} onChange={(megapixels) => patch({ megapixels })} />
        )}
        <Segmented
          label="Units"
          value={state.units}
          options={[
            { value: "metric", label: "Metric" },
            { value: "imperial", label: "Imperial" },
          ]}
          onChange={(units) => dispatch({ type: "global", patch: { units } })}
        />
        <Toggle label="Rule-of-thirds grid" checked={state.grid} onChange={(grid) => dispatch({ type: "global", patch: { grid } })} />
        <Toggle
          label="Highlight zebras"
          checked={state.zebra}
          onChange={(zebra) => dispatch({ type: "global", patch: { zebra } })}
          hint="Stripes over parts that will clip to pure white."
        />
        <button type="button" className="btn ghost" onClick={() => dispatch({ type: "reset" })}>
          Reset everything
        </button>
      </Section>

      <Section id="compare" title="Compare A / B" active={tab === "compare"}>
        <Compare state={state} both={derivedBoth} dispatch={dispatch} />
      </Section>
      <p className="muted small credit">
        Aperture snaps to third stops ({fstop(nearestStop(setup.aperture))}). Camera and lens list adapted from{" "}
        <a href="https://github.com/jherr/depth-of-field" target="_blank" rel="noreferrer">
          jherr/depth-of-field
        </a>{" "}
        (MIT).
      </p>
    </div>
  );
}
