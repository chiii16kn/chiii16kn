// ============================================================
// 「見本の冷蔵庫で試す」：食材を入れる前に、アプリの良さを体験してもらうための見本データです。
//   ・始めるとき、今のデータを別の場所にしまい（DEMO_BACKUP_KEY）、見本の食材を入れます
//   ・終わるときは、しまっておいたデータに戻します（見本で作った記録も消えます）
// 見本の食材の id は "demo-" で始まるので、見本かどうかが分かります。
// ============================================================

import { addDays } from "./dates";
import { createItem, isLeftoverDish } from "./inventory";
import type { AppData, DateString, Ingredient } from "./types";

export const DEMO_BACKUP_KEY = "recipe-app:before-demo";

/** 見本の食材：[名前, 量, 単位, 何日前に買ったか, 日持ちの日数] */
const DEMO_ITEMS: [string, number, string, number, number][] = [
  ["小松菜", 1, "束", 1, 2], // あと1日
  ["鶏もも肉", 300, "g", 0, 1], // あと1日
  ["もやし", 200, "g", 1, 1], // 今日まで
  ["豆腐", 1, "丁", 1, 5],
  ["しめじ", 1, "袋", 1, 5],
  ["キャベツ", 0.5, "玉", 2, 7],
  ["牛乳", 500, "ml", 2, 5],
  ["玉ねぎ", 3, "個", 3, 14],
  ["にんじん", 2, "本", 3, 7],
  ["卵", 6, "個", 4, 14],
];

function demoItem([name, amount, unit, ago, days]: (typeof DEMO_ITEMS)[number], today: DateString, i: number): Ingredient {
  const item = createItem({ name, amount, unit, purchasedOn: addDays(today, -ago), baseDays: days });
  return { ...item, id: `demo-${i}-${item.id}` };
}

/** 見本のデータ（設定・保存したレシピはそのまま引きつぎます） */
export function demoData(today: DateString, current: AppData): AppData {
  return {
    ...current,
    items: DEMO_ITEMS.map((x, i) => demoItem(x, today, i)),
    plan: null,
    shopping: [],
  };
}

/** 見本の食材がまだ冷蔵庫に入っているか */
export function hasDemoItems(data: Pick<AppData, "items">): boolean {
  return data.items.some((x) => x.id.startsWith("demo-"));
}

/**
 * 見本を終えたときのデータ：始める前のデータに戻します。
 * ただし、見本の間に自分で入れた食材（見本・作り置き以外）は残します（せっかく入れた物が消えないように）。
 */
export function endDemo(current: AppData, before: AppData | null): AppData {
  const own = current.items.filter((x) => !x.id.startsWith("demo-") && !isLeftoverDish(x));
  if (!before) return { ...current, items: own, plan: null };
  const added = own.filter((x) => !before.items.some((y) => y.id === x.id));
  return { ...before, items: [...before.items, ...added] };
}
