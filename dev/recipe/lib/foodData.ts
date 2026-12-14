// ============================================================
// 食材表：食材ごとの「冷蔵での日持ちの最短目安」と、よく買う量をまとめた表です。
//
// ★日数はわざと短め（最短の目安）にしています。
//   長めに書くと「まだ大丈夫」と思って傷んだ物を食べる危険があるため、
//   「この日までに使い切れば安心しやすい」という側に寄せています。
//   パッケージに消費期限が書いてあれば、そちらを手で入力してもらう前提です。
//
// 練習：ここの days を変えると、その食材の自動の期限が変わります。
// ============================================================

import { canonicalName, sameIngredient } from "./normalize";

export type FoodCategory = "野菜" | "きのこ" | "肉" | "魚" | "卵・乳" | "大豆・加工品" | "主食" | "果物" | "その他";

export interface FoodInfo {
  name: string;
  category: FoodCategory;
  /** 冷蔵（または通常の保存）での日持ちの最短目安（日） */
  days: number;
  /** よく買う量（タップで追加するときに使います） */
  amount: number;
  unit: string;
  /** よく買う量のおおよその値段（円・税込みの目安）。「記録」の「○円分を使い切った」に使います */
  price?: number;
  /** よく買う食材のボタンに最初から出すか */
  quick?: boolean;
}

export const FOOD_TABLE: FoodInfo[] = [
  // 野菜
  { name: "玉ねぎ", category: "野菜", days: 14, amount: 3, unit: "個", price: 150, quick: true },
  { name: "じゃがいも", category: "野菜", days: 14, amount: 3, unit: "個", price: 180, quick: true },
  { name: "にんじん", category: "野菜", days: 7, amount: 2, unit: "本", price: 120, quick: true },
  { name: "キャベツ", category: "野菜", days: 7, amount: 1, unit: "玉", price: 250, quick: true },
  { name: "白菜", category: "野菜", days: 5, amount: 1, unit: "個", price: 350 },
  { name: "大根", category: "野菜", days: 5, amount: 1, unit: "本", price: 200 },
  { name: "もやし", category: "野菜", days: 1, amount: 200, unit: "g", price: 40, quick: true },
  { name: "ほうれん草", category: "野菜", days: 2, amount: 1, unit: "束", price: 180 },
  { name: "小松菜", category: "野菜", days: 2, amount: 1, unit: "束", price: 150 },
  { name: "チンゲン菜", category: "野菜", days: 3, amount: 1, unit: "株", price: 80 },
  { name: "水菜", category: "野菜", days: 2, amount: 1, unit: "袋", price: 120 },
  { name: "にら", category: "野菜", days: 2, amount: 1, unit: "束", price: 120 },
  { name: "オクラ", category: "野菜", days: 3, amount: 1, unit: "袋", price: 150 },
  { name: "さつまいも", category: "野菜", days: 14, amount: 1, unit: "本", price: 200 },
  { name: "れんこん", category: "野菜", days: 5, amount: 1, unit: "節", price: 250 },
  { name: "ねぎ", category: "野菜", days: 5, amount: 1, unit: "本", price: 100, quick: true },
  { name: "トマト", category: "野菜", days: 4, amount: 2, unit: "個", price: 250 },
  { name: "きゅうり", category: "野菜", days: 3, amount: 2, unit: "本", price: 120 },
  { name: "なす", category: "野菜", days: 3, amount: 2, unit: "本", price: 160 },
  { name: "ピーマン", category: "野菜", days: 5, amount: 4, unit: "個", price: 130 },
  { name: "ブロッコリー", category: "野菜", days: 2, amount: 1, unit: "株", price: 250 },
  { name: "レタス", category: "野菜", days: 3, amount: 1, unit: "玉", price: 200 },
  { name: "ごぼう", category: "野菜", days: 5, amount: 1, unit: "本", price: 150 },
  { name: "かぼちゃ", category: "野菜", days: 5, amount: 1, unit: "個", price: 400 },
  { name: "生姜", category: "野菜", days: 7, amount: 1, unit: "個", price: 100 },
  { name: "にんにく", category: "野菜", days: 14, amount: 1, unit: "個", price: 150 },
  // きのこ
  { name: "しめじ", category: "きのこ", days: 3, amount: 1, unit: "袋", price: 100 },
  { name: "えのき", category: "きのこ", days: 3, amount: 1, unit: "袋", price: 100 },
  { name: "しいたけ", category: "きのこ", days: 3, amount: 1, unit: "パック", price: 200 },
  { name: "まいたけ", category: "きのこ", days: 3, amount: 1, unit: "パック", price: 120 },
  { name: "エリンギ", category: "きのこ", days: 4, amount: 1, unit: "パック", price: 150 },
  // 肉（生の肉は傷みやすいので短め）
  { name: "豚こま肉", category: "肉", days: 2, amount: 200, unit: "g", price: 300, quick: true },
  { name: "豚バラ肉", category: "肉", days: 2, amount: 200, unit: "g", price: 400 },
  { name: "鶏もも肉", category: "肉", days: 1, amount: 300, unit: "g", price: 400, quick: true },
  { name: "鶏むね肉", category: "肉", days: 1, amount: 300, unit: "g", price: 250 },
  { name: "ひき肉", category: "肉", days: 1, amount: 200, unit: "g", price: 300 },
  { name: "牛肉", category: "肉", days: 2, amount: 200, unit: "g", price: 600 },
  { name: "ベーコン", category: "肉", days: 3, amount: 1, unit: "パック", price: 200 },
  { name: "ハム", category: "肉", days: 3, amount: 1, unit: "パック", price: 200 },
  { name: "ウインナー", category: "肉", days: 5, amount: 1, unit: "袋", price: 250 },
  // 魚
  { name: "鮭", category: "魚", days: 1, amount: 2, unit: "切れ", price: 400 },
  { name: "刺身", category: "魚", days: 0, amount: 1, unit: "パック", price: 500 },
  { name: "たら", category: "魚", days: 1, amount: 2, unit: "切れ", price: 350 },
  { name: "えび", category: "魚", days: 1, amount: 100, unit: "g", price: 300 },
  { name: "さば缶", category: "魚", days: 365, amount: 1, unit: "缶", price: 200 },
  { name: "ツナ缶", category: "魚", days: 365, amount: 1, unit: "缶", price: 150 },
  // 卵・乳
  { name: "卵", category: "卵・乳", days: 14, amount: 10, unit: "個", price: 280, quick: true },
  { name: "牛乳", category: "卵・乳", days: 5, amount: 1000, unit: "ml", price: 230, quick: true },
  { name: "ヨーグルト", category: "卵・乳", days: 7, amount: 1, unit: "個", price: 180 },
  { name: "チーズ", category: "卵・乳", days: 7, amount: 1, unit: "袋", price: 300 },
  // 大豆・加工品
  { name: "豆腐", category: "大豆・加工品", days: 3, amount: 1, unit: "丁", price: 80, quick: true },
  { name: "納豆", category: "大豆・加工品", days: 7, amount: 3, unit: "パック", price: 100, quick: true },
  { name: "油揚げ", category: "大豆・加工品", days: 3, amount: 2, unit: "枚", price: 100 },
  { name: "ちくわ", category: "大豆・加工品", days: 4, amount: 4, unit: "本", price: 120 },
  { name: "厚揚げ", category: "大豆・加工品", days: 3, amount: 1, unit: "枚", price: 120 },
  // 主食
  { name: "ごはん", category: "主食", days: 1, amount: 1, unit: "膳", price: 50 },
  { name: "食パン", category: "主食", days: 3, amount: 6, unit: "枚", price: 180 },
  { name: "うどん", category: "主食", days: 3, amount: 3, unit: "玉", price: 120 },
  { name: "焼きそば麺", category: "主食", days: 3, amount: 3, unit: "玉", price: 200 },
  { name: "パスタ", category: "主食", days: 365, amount: 500, unit: "g", price: 250 },
  // 果物
  { name: "バナナ", category: "果物", days: 4, amount: 1, unit: "房", price: 200 },
  { name: "りんご", category: "果物", days: 14, amount: 2, unit: "個", price: 300 },
];

/** 表にない食材の仮の日数。分からない物は短めにしておきます */
export const DEFAULT_DAYS = 3;

/** 冷凍したときの日持ちの最短目安（家庭の冷凍庫の場合） */
export const FROZEN_DAYS: Record<FoodCategory, number> = {
  野菜: 30,
  きのこ: 30,
  肉: 14,
  魚: 14,
  "卵・乳": 14,
  "大豆・加工品": 14,
  主食: 30,
  果物: 30,
  その他: 14,
};

/** 食材名から表の行を探します。見つからなければ null */
export function findFood(name: string): FoodInfo | null {
  if (!name.trim()) return null;
  const key = canonicalName(name);
  // まず完全一致（別名を含む）、なければ「含む」で探します
  return (
    FOOD_TABLE.find((f) => canonicalName(f.name) === key) ??
    FOOD_TABLE.find((f) => sameIngredient(f.name, name)) ??
    null
  );
}

/** 量の単位の選択肢 */
export const UNITS = ["個", "本", "g", "ml", "パック", "袋", "玉", "束", "枚", "切れ", "丁", "株", "缶", "膳", "房", "節"];
