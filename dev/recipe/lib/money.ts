// ============================================================
// 「何円分の食材を使い切ったか／捨ててしまったか」の目安です。
// 人気の食品ロス対策アプリにある「救った金額」を、食材表のおおよその値段から計算します。
//   ・使い切った：よく買う量（1パックなど）の値段
//   ・捨てた　　：捨てた時に残っていた量の分の値段
// 値段はスーパーの一般的な目安で、実際の値段ではありません（画面にもそう書きます）。
// ============================================================

import { findFood } from "./foodData";
import { convertAmount } from "./inventory";
import type { DateString, FoodEvent } from "./types";

/** 食材の値段の目安（円・10円単位）。分からない物や作り置きは 0 */
export function estimateValue(name: string, amount?: number | null, unit?: string): number {
  if (/作り置き/.test(name)) return 0;
  const food = findFood(name);
  if (!food?.price) return 0;
  let ratio = 1;
  if (amount !== undefined && amount !== null && unit) {
    const conv = convertAmount(amount, unit, food.unit);
    if (conv !== null) ratio = Math.min(3, Math.max(0.1, conv / food.amount));
  }
  return Math.round((food.price * ratio) / 10) * 10;
}

/** 記録1件の金額（記録に金額がない古いデータは、よく買う量の値段で数えます） */
export function eventValue(e: FoodEvent): number {
  return e.value ?? estimateValue(e.name);
}

/** 今月の「使い切った金額」「捨ててしまった金額」 */
export function monthMoney(log: FoodEvent[], today: DateString): { saved: number; wasted: number } {
  const ym = today.slice(0, 7);
  let saved = 0;
  let wasted = 0;
  for (const e of log) {
    if (e.date.slice(0, 7) !== ym) continue;
    if (e.kind === "used") saved += eventValue(e);
    else wasted += eventValue(e);
  }
  return { saved, wasted };
}

/** 1,280 のように、3けたごとに区切ります */
export function yen(n: number): string {
  return n.toLocaleString("ja-JP");
}
