// ============================================================
// 「作った」記録から、最近食べた物・最近食べていない食材を計算します。
// 同じ物ばかりにならないよう、提案のときに使います。
// ============================================================

import { diffDays } from "./dates";
import { canonicalName, sameIngredient } from "./normalize";
import type { AppData, DateString, MealRecord } from "./types";

/** 最近（days 日以内）の記録を、新しい順に返します */
export function recentMeals(history: MealRecord[], today: DateString, days = 7): MealRecord[] {
  return history
    .filter((m) => {
      const ago = diffDays(m.date, today);
      return ago >= 0 && ago <= days;
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * 最近（days 日以内）食べていない食材を返します。
 * 候補は「よく買う食材」と「今の在庫」です。
 */
export function notRecentlyEaten(data: Pick<AppData, "history" | "buyStats" | "items">, today: DateString, days = 14): string[] {
  // 「作った」記録が1件もないうちは、何を食べていないか分からないので何も返しません
  if (data.history.length === 0) return [];
  const eaten = recentMeals(data.history, today, days).flatMap((m) => m.ingredients);
  const candidates = [...Object.keys(data.buyStats), ...data.items.map((x) => x.name)];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of candidates) {
    const key = canonicalName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!eaten.some((e) => sameIngredient(e, name))) result.push(name);
  }
  return result;
}
