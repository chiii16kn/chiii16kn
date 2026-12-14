/**
 * 量を読みやすい文字にします。
 * 例：0.5本 → 1/2本、1.5玉 → 1と1/2玉、0.333… → 1/3、0.30000000000000004 → 0.3
 * g・ml などの細かい単位は分数にせず、小数のまま（多くても1けた）にします。
 */
const FINE_UNITS = ["g", "ml", "kg", "l", "L", "cc"];

const FRACTIONS: [number, string][] = [
  [0.25, "1/4"],
  [1 / 3, "1/3"],
  [0.5, "1/2"],
  [2 / 3, "2/3"],
  [0.75, "3/4"],
];

export function fmtNumber(n: number, unit = ""): string {
  if (!Number.isFinite(n)) return "0";
  if (Number.isInteger(n)) return String(n);
  if (FINE_UNITS.includes(unit)) return String(Math.round(n * 10) / 10);
  const whole = Math.floor(n);
  const rest = n - whole;
  const hit = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.02);
  if (hit) return whole > 0 ? `${whole}と${hit[1]}` : hit[1];
  // 1/2 などに近くない端数は、小数1けたで
  const r = Math.round(n * 10) / 10;
  return String(r);
}

/** 量＋単位（量が分からない物は「適量」など） */
export function fmtAmount(amount: number | null, unit: string): string {
  if (amount === null) return unit || "適量";
  return `${fmtNumber(amount, unit)}${unit}`;
}
