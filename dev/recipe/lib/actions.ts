// ============================================================
// 複数の画面で使う「データ全体の書き換え」をまとめたファイルです。
// ============================================================

import { addItem } from "./inventory";
import { recordBuy } from "./quickAdd";
import type { AppData, Ingredient } from "./types";

/** 食材を在庫に加え、よく買う記録も1回分増やします */
export function addToStore(d: AppData, item: Ingredient): AppData {
  return { ...d, items: addItem(d.items, item), buyStats: recordBuy(d.buyStats, item.name, item.amount, item.unit) };
}
