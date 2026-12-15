// ============================================================
// 「何人分で作るか」と、データの守り（バックアップの声かけ）です。
//   ・見本レシピは1人分。設定で「2人分」にすると、材料の量を2倍にします
//   ・作った量に合わせて在庫から引くので、2人暮らしでも在庫の数が合います
// ============================================================

import { diffDays } from "./dates";
import type { DateString, Plan, Recipe, RecipeIngredient, Settings } from "./types";

/**
 * 「何人分で作るか」の設定を画面に出すか。
 * 指示書（一人暮らし）にない機能のため、2026-12-15 に隠しました。false の間は、いつも1人分です。
 * 戻すときは true にして、設定画面の「何人分」を出し直します。
 */
export const SERVINGS_VISIBLE = false;

/** 献立・依頼文に使う人数。設定を隠している間は、前に2人分にしていても1人分にします */
export function activeServings(settings: Pick<Settings, "servings"> | undefined): number {
  return SERVINGS_VISIBLE ? servingsOf(settings) : 1;
}

/** 設定の人数（1〜6、なければ1） */
export function servingsOf(settings: Pick<Settings, "servings"> | undefined): number {
  const n = settings?.servings;
  if (typeof n !== "number" || !Number.isFinite(n)) return 1;
  return Math.min(6, Math.max(1, Math.round(n)));
}

/** g・ml は整数に、それ以外（個・本・大さじ…）は 1/4 きざみに近づけます */
export function scaleAmount(amount: number | null, unit: string, factor: number): number | null {
  if (amount === null || factor === 1) return amount;
  const v = amount * factor;
  if (["g", "ml", "cc"].includes(unit)) return Math.max(1, Math.round(v));
  // 1/3 などはそのまま（表示で 1/3・2/3 と出ます）。それ以外は 1/4 きざみ
  const thirds = Math.round(v * 3) / 3;
  if (Math.abs(thirds - v) < 0.01 && !Number.isInteger(v * 4)) return Math.round(v * 100) / 100;
  return Math.max(0.25, Math.round(v * 4) / 4);
}

/** レシピの材料を n 人分にします（すでに n 人分なら、そのまま） */
export function scaleRecipe<T extends Omit<Recipe, "why"> | Recipe>(recipe: T, servings: number): T {
  const from = recipe.servings ?? 1;
  if (from === servings) return recipe;
  const factor = servings / from;
  const ingredients: RecipeIngredient[] = recipe.ingredients.map((i) => ({ ...i, amount: scaleAmount(i.amount, i.unit, factor) }));
  return { ...recipe, ingredients, servings };
}

/** Claude の献立に「何人分で頼んだか」の印を付けます（あとでレシピ帳に保存したとき用） */
export function tagPlanServings(plan: Plan, servings: number): Plan {
  if (servings === 1) return plan;
  return {
    ...plan,
    days: plan.days.map((d) => ({ ...d, recipes: d.recipes.map((r) => ({ ...r, servings: r.servings ?? servings })) })),
  };
}

/** 人数の表示（1人分のときは出さない） */
export function servingsLabel(recipe: Pick<Recipe, "servings">): string | null {
  const n = recipe.servings ?? 1;
  return n > 1 ? `👥 ${n}人分` : null;
}

/**
 * バックアップをすすめるかどうか。
 * 食材が5品以上あり、一度もしていないか、前回から30日以上たっていたら「すすめる」。
 * （ブラウザのデータは、端末の容量不足や、iPhone で長く開かないと消えることがあるため）
 */
export function backupDue(settings: Pick<Settings, "lastBackup">, itemCount: number, today: DateString): { due: boolean; days: number | null } {
  if (itemCount < 5) return { due: false, days: null };
  if (!settings.lastBackup) return { due: true, days: null };
  const days = diffDays(settings.lastBackup, today);
  return { due: days >= 30, days };
}
