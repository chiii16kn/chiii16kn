// ============================================================
// レシピと在庫の「突き合わせ」をまとめたファイルです。
//   ・代わりの食材への置きかえ（ほうれん草のおひたし → 小松菜しかなければ小松菜のおひたし）
//   ・そのレシピが在庫をどれだけ使えるか（点数・足りない物・早めに使う食材を使うか）
// 「お試しで作る」と「レシピ」画面の両方で使います。
//
// たとえ話：
//   レシピの材料欄に「ほうれん草（小松菜でもOK）」と書いてあるとき、
//   冷蔵庫を見て、傷みそうなほうを選んで材料欄を書き直すイメージです。
// ============================================================

import { convertAmount, roundAmount } from "./inventory";
import { findFood } from "./foodData";
import { canonicalName, sameIngredient } from "./normalize";
import { diffDays } from "./dates";
import type { DateString, Recipe, RecipeIngredient } from "./types";

/** 突き合わせに使う在庫の1行（期限が近い順に並べて渡します） */
export interface StockRow {
  name: string;
  amount: number;
  unit: string;
  /** 期限の目安の日付 */
  expiry: DateString;
}

/** 量のない材料（調味料など）は在庫で管理しません */
const tracked = (i: RecipeIngredient) => i.amount !== null;

/**
 * 期限までの日数から「使いたさ」の重みを決めます。
 * 今日まで→8、あと1日→6、あと2日→4、それより先は 1〜1.75 くらい。
 * 実際の点は「重み × 在庫の何割を使うか」なので、まとめて使うレシピほど高くなります。
 * 早めに使う食材を、ほかの何より優先させるため、差を大きくしています。
 */
export function urgencyWeight(daysLeft: number): number {
  if (daysLeft <= 0) return 8;
  if (daysLeft === 1) return 6;
  if (daysLeft === 2) return 4;
  return 1 + 3 / (daysLeft + 1);
}

/** その材料に使える在庫の行（名前が合い、単位が換算できる物） */
export function rowsFor<T extends StockRow>(rows: T[], name: string, unit: string): T[] {
  return rows.filter((r) => r.amount > 0 && sameIngredient(r.name, name) && convertAmount(1, r.unit, unit) !== null);
}

/**
 * 代わりの食材に置きかえるときの量。
 * 単位が換算できればそのまま（150g → 150g）。
 * できなければ「よく買う量」の割合で合わせます（しめじ 0.5袋 → まいたけ 0.5パック）。
 */
export function altAmount(ing: RecipeIngredient, altName: string, altUnit: string): { amount: number; unit: string } {
  const amount = ing.amount ?? 1;
  const same = convertAmount(amount, ing.unit, altUnit);
  if (same !== null) return { amount: same, unit: altUnit };
  const from = findFood(ing.name);
  const to = findFood(altName);
  if (from && to && from.unit === ing.unit && to.unit === altUnit) {
    return { amount: roundAmount((amount / from.amount) * to.amount), unit: altUnit };
  }
  return { amount, unit: altUnit };
}

export interface Swap {
  from: string;
  to: string;
}

/**
 * 在庫に合わせて、代わりの食材に置きかえたレシピを作ります。
 * ・元の食材と代わりの食材のうち、在庫にあって期限がいちばん近い物を選びます
 * ・どれも在庫になければ、元のまま（買い足す前提）
 * ・1つのレシピの中で、同じ食材を2回選ばないようにします
 * ・料理名と作り方の文の中の食材名も、置きかえた名前に直します
 */
export function adaptRecipe<R extends Pick<Recipe, "name" | "ingredients" | "steps">>(
  recipe: R,
  rows: StockRow[],
): { recipe: R; swaps: Swap[] } {
  const swaps: Swap[] = [];
  const taken = new Set(recipe.ingredients.filter((i) => !i.alts?.length).map((i) => canonicalName(i.name)));
  const ingredients = recipe.ingredients.map((ing) => {
    if (!tracked(ing) || !ing.alts?.length) return ing;
    const options = [ing.name, ...ing.alts].filter((o) => !taken.has(canonicalName(o)));
    let best: { name: string; unit: string; expiry: DateString; cover: number } | null = null;
    for (const name of options) {
      // 単位が違っても代わりに使えるよう、まずは名前だけで在庫を探します
      const hit = rows.filter((r) => r.amount > 0 && sameIngredient(r.name, name));
      if (!hit.length) continue;
      const need = name === ing.name ? { amount: ing.amount ?? 1, unit: ing.unit } : altAmount(ing, name, hit[0].unit);
      const usable = rowsFor(hit, name, need.unit);
      if (!usable.length) continue;
      const have = usable.reduce((s, r) => s + (convertAmount(r.amount, r.unit, need.unit) ?? 0), 0);
      const cover = Math.min(1, have / need.amount);
      const expiry = usable[0].expiry;
      // 期限が近い物を優先。同じなら、たくさんある物（足りる物）を優先
      if (!best || expiry < best.expiry || (expiry === best.expiry && cover > best.cover)) {
        best = { name, unit: need.unit, expiry, cover };
      }
    }
    const chosen = best?.name ?? ing.name;
    taken.add(canonicalName(chosen));
    if (!best || chosen === ing.name) return ing;
    swaps.push({ from: ing.name, to: chosen });
    const a = altAmount(ing, chosen, best.unit);
    return { ...ing, name: chosen, amount: a.amount, unit: a.unit, alts: [ing.name, ...ing.alts.filter((x) => x !== chosen)] };
  });
  if (!swaps.length) return { recipe, swaps };
  const rename = (s: string) => swaps.reduce((t, w) => t.split(w.from).join(w.to), s);
  return {
    recipe: { ...recipe, name: rename(recipe.name), ingredients, steps: recipe.steps.map(rename) },
    swaps,
  };
}

/** 材料1つ分の「そろっているか」 */
export interface IngredientStatus {
  ingredient: RecipeIngredient;
  /** 在庫で足りている割合（0〜1）。調味料は 1 */
  cover: number;
  /** 期限まであと何日の在庫を使うか（在庫がなければ null） */
  daysLeft: number | null;
}

export interface MatchInfo {
  statuses: IngredientStatus[];
  /** 量のある材料の数 */
  total: number;
  /** そのうち在庫で足りている数 */
  have: number;
  /** 使える、早めに使う食材（あと2日以内）の名前 */
  urgentUsed: string[];
  /** 並べ替えに使う点数（大きいほど、今の在庫を使い切れる） */
  score: number;
}

/** レシピが今の在庫をどれだけ使えるかを調べます（rows は期限の近い順） */
export function matchRecipe(recipe: Pick<Recipe, "ingredients">, rows: StockRow[], today: DateString): MatchInfo {
  const statuses: IngredientStatus[] = [];
  const urgentUsed: string[] = [];
  let score = 0;
  let total = 0;
  let have = 0;
  for (const ing of recipe.ingredients) {
    if (!tracked(ing) || ing.amount === null) {
      statuses.push({ ingredient: ing, cover: 1, daysLeft: null });
      continue;
    }
    total++;
    const usable = rowsFor(rows, ing.name, ing.unit);
    const amount = usable.reduce((s, r) => s + (convertAmount(r.amount, r.unit, ing.unit) ?? 0), 0);
    const cover = Math.min(1, amount / ing.amount);
    const daysLeft = usable.length ? diffDays(today, usable[0].expiry) : null;
    if (cover >= 1) have++;
    if (daysLeft !== null) {
      // 在庫の何割を使うか（の平方根）× 急ぎ具合。たくさん使うほど高い点。平方根にするのは、牛乳のように
      // 1回に少ししか使わない食材でも、期限が近ければしっかり点が付くようにするためです
      score += cover * (1 + urgencyWeight(daysLeft) * Math.sqrt(Math.min(1, ing.amount / Math.max(amount, 0.0001))));
      if (daysLeft <= 2 && !urgentUsed.includes(ing.name)) urgentUsed.push(ing.name);
    }
    score -= 2.5 * (1 - cover);
    statuses.push({ ingredient: ing, cover, daysLeft });
  }
  return { statuses, total, have, urgentUsed, score };
}

/** そのレシピ（代わりの食材も含めて）が、指定の食材を使うか */
export function recipeUses(recipe: Pick<Recipe, "ingredients">, name: string): boolean {
  return recipe.ingredients.some((i) => sameIngredient(i.name, name) || (i.alts ?? []).some((a) => sameIngredient(a, name)));
}
