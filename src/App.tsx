import { useEffect, useMemo, useReducer, useState } from "react";
import { encodeState, loadState, reducer, saveState, shareUrl, type Setup } from "./state";
import { derive } from "./derive";
import { dist, fstop, mm } from "./format";
import Preview from "./ui/Preview";
import FocusMap from "./ui/FocusMap";
import Readouts from "./ui/Readouts";
import Panel, { TABS, type Tab } from "./ui/Panel";

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [tab, setTab] = useState<Tab>("lens");
  const [toast, setToast] = useState("");
  const setup = state.setups[state.active];
  const both = useMemo(() => [derive(state.setups[0]), derive(state.setups[1])] as const, [state.setups]);
  const d = both[state.active];
  const names = ["A", "B"];

  // Persist locally and keep the URL shareable
  useEffect(() => {
    const id = setTimeout(() => {
      saveState(state);
      history.replaceState(null, "", `#s=${encodeState(state)}`);
    }, 250);
    return () => clearTimeout(id);
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  async function share() {
    const url = shareUrl(state);
    try {
      if (navigator.share) await navigator.share({ title: "SadmanOptics setup", url });
      else {
        await navigator.clipboard.writeText(url);
        setToast("Link copied");
      }
    } catch {
      /* cancelled */
    }
  }

  const patch = (p: Partial<Setup>) => dispatch({ type: "patch", patch: p });
  const summary = (i: 0 | 1) => {
    const s = state.setups[i];
    return `${mm(s.focal)} ${fstop(s.aperture)} · ${both[i].sensor.label.split(" (")[0]}`;
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src="./icon.svg" alt="" width={28} height={28} />
          <span>
            Sadman<b>Optics</b>
          </span>
        </div>
        <div className="ab" role="tablist" aria-label="Setup">
          {([0, 1] as const).map((i) => (
            <button
              key={i}
              role="tab"
              aria-selected={state.active === i}
              className={state.active === i ? "on" : ""}
              onClick={() => dispatch({ type: "active", index: i })}
            >
              <b>{names[i]}</b>
              <span>{summary(i)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn small" onClick={share}>
          Share
        </button>
      </header>

      <main className="layout">
        <div className="stage">
          <div className="stage-sticky">
            <Preview
              setup={setup}
              d={d}
              grid={state.grid}
              zebra={state.zebra}
              label={`${names[state.active]} · ${mm(setup.focal)} ${fstop(setup.aperture)}`}
              focusLabel={dist(d.focus, state.units)}
            />
          </div>
          <Readouts
            setup={setup}
            d={d}
            units={state.units}
            onHyperfocal={() =>
              patch(
                setup.focusLock
                  ? { focusLock: false, focusDist: Math.round(d.dof.hyperfocal) }
                  : { focusDist: Math.round(d.dof.hyperfocal) },
              )
            }
          />
          <FocusMap setup={setup} d={d} units={state.units} onChange={patch} />
        </div>

        <aside className="side">
          <nav className="tabs" aria-label="Controls">
            {TABS.map((t) => (
              <button key={t.id} type="button" className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <Panel state={state} setup={setup} d={d} derivedBoth={[both[0], both[1]]} dispatch={dispatch} tab={tab} />
        </aside>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
