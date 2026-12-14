// ============================================================
// 献立（レシピの提案）に関する計算をまとめたファイルです。
// ・レシピに対して、在庫で足りない食材と量を求める
// ・苦手な食材・アレルギーの食材を含むレシピを外す
// ・買い足しリストをまとめる
// ============================================================

import { convertAmount, findStock, roundAmount } from "./inventory";
import { findFood } from "./foodData";
import { includesIngredient, sameIngredient } from "./normalize";
import type { Ingredient, Plan, Recipe, RecipeIngredient, Settings, ShoppingItem } from "./types";

/**
 * 在庫にその食材が、指定の単位で何ある量か（換算できる物だけ合計）。
 * 名前は合うが単位が換算できない在庫（例：在庫は「g」、レシピは「個」）は uncomparable で知らせます。
 */
export function stockAmount(items: Ingredient[], name: string, unit: string): { amount: number; uncomparable: boolean } {
  let amount = 0;
  let uncomparable = false;
  for (const x of findStock(items, name)) {
    const v = convertAmount(x.amount, x.unit, unit);
    if (v === null) uncomparable = true;
    else amount += v;
  }
  return { amount: roundAmount(amount), uncomparable };
}

/** 調味料など、在庫で管理しない材料か（量が書いていない物） */
export function isUntracked(ing: RecipeIngredient): boolean {
  return ing.amount === null;
}

export interface Missing {
  name: string;
  /** 足りない量 */
  amount: number;
  unit: string;
  /** どのレシピのためか（まとめて買い物リストに入れるとき用） */
  forRecipe?: string;
}

/** レシピを作るのに、在庫で足りない食材と量 */
export function missingForRecipe(recipe: Recipe, items: Ingredient[]): Missing[] {
  const result: Missing[] = [];
  for (const ing of recipe.ingredients) {
    if (isUntracked(ing) || ing.amount === null) continue;
    const have = stockAmount(items, ing.name, ing.unit);
    // 単位が比べられない在庫があるときは「ある」とみなします（「作った」のときに確認します）
    if (have.uncomparable) continue;
    const lack = roundAmount(ing.amount - have.amount);
    if (lack > 0) result.push({ name: ing.name, amount: lack, unit: ing.unit });
  }
  return result;
}

/** そのレシピが、苦手・アレルギーの食材のどれを含むか */
export function avoidedIn(recipe: Pick<Recipe, "ingredients">, settings: Settings): string[] {
  const avoid = [...settings.allergies, ...settings.dislikes];
  return recipe.ingredients.filter((i) => includesIngredient(avoid, i.name)).map((i) => i.name);
}

/**
 * 献立から、苦手・アレルギーの食材を含むレシピを外します。
 * Claude には依頼文で「使わないで」と伝えていますが、念のためアプリでも確かめます。
 */
export function removeAvoided(plan: Plan, settings: Settings): { plan: Plan; removed: string[] } {
  const removed: string[] = [];
  const days = plan.days
    .map((d) => ({
      ...d,
      recipes: d.recipes.filter((r) => {
        const hit = avoidedIn(r, settings);
        if (hit.length) removed.push(`${r.name}（${hit.join("・")}）`);
        return hit.length === 0;
      }),
    }))
    .filter((d) => d.recipes.length > 0);
  const avoid = [...settings.allergies, ...settings.dislikes];
  const shopping = plan.shopping.filter((s) => !includesIngredient(avoid, s.name));
  return { plan: { ...plan, days, shopping }, removed };
}

/**
 * 買い物リストに食材を足します。同じ食材・同じ単位でまだ買っていない物があれば量をまとめます。
 */
export function mergeShopping(list: ShoppingItem[], adds: ShoppingItem[]): ShoppingItem[] {
  const out = [...list];
  for (const a of adds) {
    const i = out.findIndex((x) => !x.checked && x.unit === a.unit && sameIngredient(x.name, a.name));
    if (i < 0) {
      out.push(a);
      continue;
    }
    const x = out[i];
    out[i] = {
      ...x,
      amount: x.amount !== null && a.amount !== null ? roundAmount(x.amount + a.amount) : (x.amount ?? a.amount),
      forRecipe: x.forRecipe.split("、").includes(a.forRecipe) || !a.forRecipe ? x.forRecipe : [x.forRecipe, a.forRecipe].filter(Boolean).join("、"),
    };
  }
  return out;
}

/** 献立の中のレシピをすべて並べます */
export function allRecipes(plan: Plan): Recipe[] {
  return plan.days.flatMap((d) => d.recipes);
}

/** まだ作っていないレシピのうち、最初の1品（「次に作るレシピ」） */
export function nextRecipe(plan: Plan): Recipe | null {
  return allRecipes(plan).find((r) => !plan.doneRecipeIds.includes(r.id)) ?? null;
}

/**
 * 買い物リストの量を、在庫に入れる量に直します。
 * レシピの量（例：0.5個）より、実際に買う量（食材表のよく買う量）のほうが現実的なので、
 * 食材表の単位で比べられるときは、多いほうにします。量が分からないときは食材表の量にします。
 */
export function amountToBuy(name: string, amount: number | null, unit: string): { amount: number; unit: string } {
  const food = findFood(name);
  if (!food) return { amount: amount && amount > 0 ? amount : 1, unit: unit || "個" };
  if (amount === null || amount <= 0) return { amount: food.amount, unit: food.unit };
  const inFoodUnit = convertAmount(amount, unit, food.unit);
  if (inFoodUnit === null) return { amount, unit };
  return { amount: Math.max(inFoodUnit, food.amount), unit: food.unit };
}
