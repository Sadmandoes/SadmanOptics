import type { Units } from "./state";

/** Distance in mm → readable string. */
export function dist(mm: number, units: Units, precise = false): string {
  if (!isFinite(mm)) return "∞";
  if (units === "imperial") {
    const inches = mm / 25.4;
    if (inches < 12) return `${inches < 3 ? inches.toFixed(1) : Math.round(inches)} in`;
    const ft = inches / 12;
    if (ft < 10 && precise) {
      const whole = Math.floor(ft);
      const rest = Math.round(inches - whole * 12);
      return rest === 12 ? `${whole + 1} ft` : `${whole} ft ${rest} in`;
    }
    return ft < 100 ? `${ft.toFixed(ft < 10 ? 1 : 0)} ft` : `${Math.round(ft).toLocaleString()} ft`;
  }
  if (mm < 10) return `${mm.toFixed(1)} mm`;
  if (mm < 1000) return `${(mm / 10).toFixed(mm < 100 || precise ? 1 : 0)} cm`;
  const m = mm / 1000;
  if (m < 10) return `${m.toFixed(2)} m`;
  if (m < 100) return `${m.toFixed(1)} m`;
  return `${Math.round(m).toLocaleString()} m`;
}

export const fstop = (n: number) => `f/${n < 10 ? n.toFixed(n % 1 === 0 ? 0 : 1) : Math.round(n)}`;
export const mm = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)}mm`;
export const deg = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)}°`;
export const pct = (n: number) => `${n < 1 ? n.toFixed(2) : n < 10 ? n.toFixed(1) : Math.round(n)}%`;
export const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(d)}`;
