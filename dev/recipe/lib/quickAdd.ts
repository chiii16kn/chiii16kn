// ============================================================
// 「よく買う食材」のボタンを作る処理です。
// 自分がよく買う物（回数の多い順）を先に、
// まだ記録が少ないうちは食材表のおすすめ（quick）で埋めます。
// 入力の手間を減らして、登録を続けやすくするための工夫です。
// ============================================================

import { FOOD_TABLE, type FoodInfo } from "./foodData";
import { basicNormalize, canonicalName, sameIngredient } from "./normalize";
import type { AppData, BuyStat } from "./types";

export interface QuickCandidate {
  name: string;
  amount: number;
  unit: string;
}

/** ボタンに出す候補を作ります（最大 limit 個） */
export function quickCandidates(buyStats: AppData["buyStats"], limit = 16): QuickCandidate[] {
  const result: QuickCandidate[] = [];
  const seen = new Set<string>();
  const push = (c: QuickCandidate) => {
    const key = canonicalName(c.name);
    if (seen.has(key) || result.length >= limit) return;
    seen.add(key);
    result.push(c);
  };
  // 1. 自分の記録（回数の多い順）。量・単位は前回と同じにします
  Object.entries(buyStats)
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "ja"))
    .forEach(([name, s]) => push({ name, amount: s.amount, unit: s.unit }));
  // 2. 食材表のおすすめ
  FOOD_TABLE.filter((f) => f.quick).forEach((f) => push({ name: f.name, amount: f.amount, unit: f.unit }));
  return result;
}

/** 買った記録を1回分増やします（量・単位は今回の物で上書き） */
export function recordBuy(
  buyStats: AppData["buyStats"],
  name: string,
  amount: number,
  unit: string,
): AppData["buyStats"] {
  const prev: BuyStat | undefined = buyStats[name];
  return { ...buyStats, [name]: { count: (prev?.count ?? 0) + 1, amount, unit } };
}

/**
 * 食材の一覧（カタログ）から探します。
 * ・分類（野菜・肉…）で絞り込めます（"すべて" なら絞り込まない）
 * ・ひらがな・カタカナ・別名でも見つかります（「たまねぎ」「タマネギ」→ 玉ねぎ）
 */
export function searchCatalog(query: string, category = "すべて"): FoodInfo[] {
  const q = basicNormalize(query);
  return FOOD_TABLE.filter((f) => category === "すべて" || f.category === category).filter(
    (f) => !q || basicNormalize(f.name).includes(q) || sameIngredient(f.name, query),
  );
}
