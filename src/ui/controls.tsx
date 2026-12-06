// Small reusable inputs.

import { useId, type ReactNode } from "react";

type SliderProps = {
  label: string;
  value: number;
  display: string;
  onChange: (v: number) => void;
  hint?: string;
  disabled?: boolean;
} & (
  | { kind: "log"; min: number; max: number } // continuous, logarithmic
  | { kind: "list"; values: number[] } // snaps to a list (f-stops, shutter speeds)
  | { kind: "linear"; min: number; max: number; step: number }
);

const STEPS = 1000;

export function Slider(p: SliderProps) {
  const id = useId();
  let pos: number;
  let max: number;
  let toValue: (pos: number) => number;
  if (p.kind === "log") {
    const a = Math.log(p.min);
    const b = Math.log(p.max);
    max = STEPS;
    pos = ((Math.log(Math.min(Math.max(p.value, p.min), p.max)) - a) / (b - a)) * STEPS;
    toValue = (x) => Math.exp(a + (x / STEPS) * (b - a));
  } else if (p.kind === "list") {
    max = p.values.length - 1;
    let best = 0;
    p.values.forEach((v, i) => {
      if (Math.abs(Math.log(v / p.value)) < Math.abs(Math.log(p.values[best] / p.value))) best = i;
    });
    pos = best;
    toValue = (x) => p.values[Math.round(x)];
  } else {
    max = Math.round((p.max - p.min) / p.step);
    pos = (p.value - p.min) / p.step;
    toValue = (x) => p.min + x * p.step;
  }
  return (
    <div className={`field slider ${p.disabled ? "is-disabled" : ""}`}>
      <div className="field-row">
        <label htmlFor={id}>{p.label}</label>
        <output htmlFor={id}>{p.display}</output>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={1}
        value={Math.round(pos)}
        disabled={p.disabled}
        onChange={(e) => p.onChange(toValue(Number(e.target.value)))}
        style={{ ["--fill" as string]: `${(pos / Math.max(1, max)) * 100}%` }}
      />
      {p.hint && <p className="hint">{p.hint}</p>}
    </div>
  );
}

export function Select({
  label,
  value,
  onChange,
  children,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <div className="field">
      {label && <span className="field-label">{label}</span>}
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            title={o.title}
            className={o.value === value ? "on" : ""}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="field toggle">
      <label htmlFor={id} className="toggle-row">
        <span>{label}</span>
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="switch" aria-hidden />
      </label>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Section({ id, title, active, children }: { id: string; title: string; active: boolean; children: ReactNode }) {
  return (
    <section className={`panel-section ${active ? "is-active" : ""}`} id={`sec-${id}`} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
