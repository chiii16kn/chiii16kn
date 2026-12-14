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
  /** よく買う食材のボタンに最初から出すか */
  quick?: boolean;
}

export const FOOD_TABLE: FoodInfo[] = [
  // 野菜
  { name: "玉ねぎ", category: "野菜", days: 14, amount: 3, unit: "個", quick: true },
  { name: "じゃがいも", category: "野菜", days: 14, amount: 3, unit: "個", quick: true },
  { name: "にんじん", category: "野菜", days: 7, amount: 2, unit: "本", quick: true },
  { name: "キャベツ", category: "野菜", days: 7, amount: 1, unit: "玉", quick: true },
  { name: "白菜", category: "野菜", days: 5, amount: 1, unit: "個" },
  { name: "大根", category: "野菜", days: 5, amount: 1, unit: "本" },
  { name: "もやし", category: "野菜", days: 1, amount: 200, unit: "g", quick: true },
  { name: "ほうれん草", category: "野菜", days: 2, amount: 1, unit: "束" },
  { name: "小松菜", category: "野菜", days: 2, amount: 1, unit: "束" },
  { name: "チンゲン菜", category: "野菜", days: 3, amount: 1, unit: "株" },
  { name: "水菜", category: "野菜", days: 2, amount: 1, unit: "袋" },
  { name: "にら", category: "野菜", days: 2, amount: 1, unit: "束" },
  { name: "オクラ", category: "野菜", days: 3, amount: 1, unit: "袋" },
  { name: "さつまいも", category: "野菜", days: 14, amount: 1, unit: "本" },
  { name: "れんこん", category: "野菜", days: 5, amount: 1, unit: "節" },
  { name: "ねぎ", category: "野菜", days: 5, amount: 1, unit: "本", quick: true },
  { name: "トマト", category: "野菜", days: 4, amount: 2, unit: "個" },
  { name: "きゅうり", category: "野菜", days: 3, amount: 2, unit: "本" },
  { name: "なす", category: "野菜", days: 3, amount: 2, unit: "本" },
  { name: "ピーマン", category: "野菜", days: 5, amount: 4, unit: "個" },
  { name: "ブロッコリー", category: "野菜", days: 2, amount: 1, unit: "株" },
  { name: "レタス", category: "野菜", days: 3, amount: 1, unit: "玉" },
  { name: "ごぼう", category: "野菜", days: 5, amount: 1, unit: "本" },
  { name: "かぼちゃ", category: "野菜", days: 5, amount: 1, unit: "個" },
  { name: "生姜", category: "野菜", days: 7, amount: 1, unit: "個" },
  { name: "にんにく", category: "野菜", days: 14, amount: 1, unit: "個" },
  // きのこ
  { name: "しめじ", category: "きのこ", days: 3, amount: 1, unit: "袋" },
  { name: "えのき", category: "きのこ", days: 3, amount: 1, unit: "袋" },
  { name: "しいたけ", category: "きのこ", days: 3, amount: 1, unit: "パック" },
  { name: "まいたけ", category: "きのこ", days: 3, amount: 1, unit: "パック" },
  { name: "エリンギ", category: "きのこ", days: 4, amount: 1, unit: "パック" },
  // 肉（生の肉は傷みやすいので短め）
  { name: "豚こま肉", category: "肉", days: 2, amount: 200, unit: "g", quick: true },
  { name: "豚バラ肉", category: "肉", days: 2, amount: 200, unit: "g" },
  { name: "鶏もも肉", category: "肉", days: 1, amount: 300, unit: "g", quick: true },
  { name: "鶏むね肉", category: "肉", days: 1, amount: 300, unit: "g" },
  { name: "ひき肉", category: "肉", days: 1, amount: 200, unit: "g" },
  { name: "牛肉", category: "肉", days: 2, amount: 200, unit: "g" },
  { name: "ベーコン", category: "肉", days: 3, amount: 1, unit: "パック" },
  { name: "ハム", category: "肉", days: 3, amount: 1, unit: "パック" },
  { name: "ウインナー", category: "肉", days: 5, amount: 1, unit: "袋" },
  // 魚
  { name: "鮭", category: "魚", days: 1, amount: 2, unit: "切れ" },
  { name: "刺身", category: "魚", days: 0, amount: 1, unit: "パック" },
  { name: "たら", category: "魚", days: 1, amount: 2, unit: "切れ" },
  { name: "えび", category: "魚", days: 1, amount: 100, unit: "g" },
  { name: "さば缶", category: "魚", days: 365, amount: 1, unit: "缶" },
  { name: "ツナ缶", category: "魚", days: 365, amount: 1, unit: "缶" },
  // 卵・乳
  { name: "卵", category: "卵・乳", days: 14, amount: 10, unit: "個", quick: true },
  { name: "牛乳", category: "卵・乳", days: 5, amount: 1000, unit: "ml", quick: true },
  { name: "ヨーグルト", category: "卵・乳", days: 7, amount: 1, unit: "個" },
  { name: "チーズ", category: "卵・乳", days: 7, amount: 1, unit: "袋" },
  // 大豆・加工品
  { name: "豆腐", category: "大豆・加工品", days: 3, amount: 1, unit: "丁", quick: true },
  { name: "納豆", category: "大豆・加工品", days: 7, amount: 3, unit: "パック", quick: true },
  { name: "油揚げ", category: "大豆・加工品", days: 3, amount: 2, unit: "枚" },
  { name: "ちくわ", category: "大豆・加工品", days: 4, amount: 4, unit: "本" },
  { name: "厚揚げ", category: "大豆・加工品", days: 3, amount: 1, unit: "枚" },
  // 主食
  { name: "ごはん", category: "主食", days: 1, amount: 1, unit: "膳" },
  { name: "食パン", category: "主食", days: 3, amount: 6, unit: "枚" },
  { name: "うどん", category: "主食", days: 3, amount: 3, unit: "玉" },
  { name: "焼きそば麺", category: "主食", days: 3, amount: 3, unit: "玉" },
  { name: "パスタ", category: "主食", days: 365, amount: 500, unit: "g" },
  // 果物
  { name: "バナナ", category: "果物", days: 4, amount: 1, unit: "房" },
  { name: "りんご", category: "果物", days: 14, amount: 2, unit: "個" },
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
