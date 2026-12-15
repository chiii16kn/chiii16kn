// ============================================================
// 献立の「日付」と「食材の期限」を突き合わせる処理です。
//   ・どのレシピを何日に作る予定か（1日目＝献立を作った日）
//   ・期限より後の日に入ってしまっている食材はないか（「期限に間に合わない」の知らせ）
//   ・レシピを献立に足すとき、期限に間に合う日に入れる
//   ・「作った」を押したとき、献立の同じ料理に印を付ける
// 献立を作った日から日がたっていても、過ぎた日の「まだ作っていない」レシピは「今日」として扱います。
// ============================================================

import { addDays, diffDays } from "./dates";
import { isLeftoverDish } from "./inventory";
import { sameIngredient } from "./normalize";
import { prioritize } from "./priority";
import type { DateString, Ingredient, Plan, PlanDay, Recipe } from "./types";

/** 献立の○日目の日付 */
export function planDayDate(plan: Pick<Plan, "createdOn">, day: number): DateString {
  return addDays(plan.createdOn, day - 1);
}

/** その日付は献立の何日目か（献立を作った日＝1日目） */
export function planDayOf(plan: Pick<Plan, "createdOn">, date: DateString): number {
  return diffDays(plan.createdOn, date) + 1;
}

/** レシピを作る予定の日。過ぎた日のまだ作っていないレシピは「今日」 */
export function recipeDate(plan: Plan, recipeId: string, today: DateString): DateString | null {
  const day = plan.days.find((d) => d.recipes.some((r) => r.id === recipeId));
  if (!day) return null;
  const date = planDayDate(plan, day.day);
  return date < today ? today : date;
}

/** 在庫の食材の行（作り置き・使い切った物・目安を過ぎた物は除く）と、その期限の日付 */
function stockRows(items: Ingredient[], today: DateString) {
  return prioritize(items, today).filter((p) => p.item.amount > 0 && p.daysLeft >= 0 && !isLeftoverDish(p.item));
}

/**
 * レシピに使う在庫のうち、いちばん早い期限（古い物から使う前提）。
 * 在庫を使わないレシピなら null。
 */
export function recipeDeadline(recipe: Pick<Recipe, "ingredients">, items: Ingredient[], today: DateString): { date: DateString; name: string } | null {
  let best: { date: DateString; name: string } | null = null;
  for (const ing of recipe.ingredients) {
    if (ing.amount === null) continue;
    const row = stockRows(items, today).find((p) => sameIngredient(p.item.name, ing.name));
    if (row && (!best || row.expiry.date < best.date)) best = { date: row.expiry.date, name: row.item.name };
  }
  return best;
}

export interface LateIngredient {
  name: string;
  /** 期限の目安の日付 */
  expiry: DateString;
}

/**
 * 期限に間に合わない材料：まだ作っていないレシピのうち、
 * 使う在庫の「どれも」が、作る予定の日より前に期限になってしまう物
 * （そのレシピのために買い物リストで新しく買う物は除きます）。
 * 結果は レシピの id → 間に合わない材料 の対応表です。
 */
export function lateIngredients(plan: Plan, items: Ingredient[], today: DateString): Map<string, LateIngredient[]> {
  const out = new Map<string, LateIngredient[]>();
  const rows = stockRows(items, today);
  for (const d of plan.days) {
    for (const r of d.recipes) {
      if (plan.doneRecipeIds.includes(r.id)) continue;
      const date = recipeDate(plan, r.id, today)!;
      const late: LateIngredient[] = [];
      for (const ing of r.ingredients) {
        if (ing.amount === null) continue;
        const matches = rows.filter((p) => sameIngredient(p.item.name, ing.name));
        if (!matches.length) continue;
        // このレシピのために新しく買う予定の物（買い物リストにある物）は、間に合わなくても大丈夫
        if (plan.shopping.some((s) => sameIngredient(s.name, ing.name) && s.forRecipe.split("、").includes(r.name))) continue;
        const latest = matches.reduce((a, b) => (a.expiry.date > b.expiry.date ? a : b));
        if (latest.expiry.date < date && !late.some((x) => sameIngredient(x.name, latest.item.name))) {
          late.push({ name: latest.item.name, expiry: latest.expiry.date });
        }
      }
      if (late.length) out.set(r.id, late);
    }
  }
  return out;
}

/** 日を番号順に並べ、レシピのない日を外します */
function tidyDays(days: PlanDay[]): PlanDay[] {
  return days.filter((d) => d.recipes.length > 0).sort((a, b) => a.day - b.day);
}

/** 献立の中で重ならない id を作ります（末尾は「-d日」の形のまま） */
function uniqueId(plan: Plan, base: string, day: number): string {
  const ids = new Set(plan.days.flatMap((d) => d.recipes.map((r) => r.id)));
  let id = `${base}-d${day}`;
  for (let k = 2; ids.has(id); k++) id = `${base}~${k}-d${day}`;
  return id;
}

/** レシピの id から「-d2」などを外した、元のレシピの id */
export function recipeBaseId(id: string): string {
  return id.replace(/(~\d+)?-d\d+$/, "");
}

/** ある日（日付）にレシピを足します。その日がまだなければ作ります */
function putOn(plan: Plan, recipe: Recipe, date: DateString): { plan: Plan; day: number; id: string } {
  const day = Math.max(1, planDayOf(plan, date));
  const id = uniqueId(plan, recipeBaseId(recipe.id), day);
  const r = { ...recipe, id };
  const exists = plan.days.some((d) => d.day === day);
  const days = exists ? plan.days.map((d) => (d.day === day ? { ...d, recipes: [...d.recipes, r] } : d)) : [...plan.days, { day, recipes: [r] }];
  return { plan: { ...plan, days: tidyDays(days) }, day, id };
}

/**
 * レシピ画面などから、レシピを献立に足します。
 *   ・「早めに使う」食材（期限まで2日以内）を使うなら、いちばん早い日（ふつうは今日）に入れる
 *   ・それ以外でも、最後の日の次では期限に間に合わないなら、間に合う日に入れる
 *     （今日〜期限の間に献立の日があれば、いちばん早い日。なければ今日）
 *   ・急がないレシピは、献立の最後の日の次の日
 */
export function addRecipeToPlan(
  plan: Plan | null,
  recipe: Recipe,
  items: Ingredient[],
  today: DateString,
): { plan: Plan; date: DateString; deadline: { date: DateString; name: string } | null } {
  const base: Plan = plan ?? { createdOn: today, source: "trial", days: [], shopping: [], comment: "", doneRecipeIds: [] };
  const deadline = recipeDeadline(recipe, items, today);
  const upcoming = base.days.map((d) => planDayDate(base, d.day)).filter((date) => date >= today).sort();
  const last = upcoming.length ? upcoming[upcoming.length - 1] : null;
  let date: DateString;
  // 期限まで2日以内の食材（「早めに使う」）は、ぎりぎりの日ではなく、いちばん早い日に
  const urgent = deadline !== null && deadline.date <= addDays(today, 2);
  if (deadline && (urgent || !last || addDays(last, 1) > deadline.date)) {
    // 今日〜期限の間で、献立のいちばん早い日（なければ今日）
    date = upcoming.find((x) => x <= deadline.date) ?? today;
  } else {
    date = last ? addDays(last, 1) : today;
  }
  const r = putOn(base, recipe, date);
  return { plan: r.plan, date, deadline };
}

/** 献立のレシピを、別の日（日付）へ移します（「今日に移す」ボタン用） */
export function moveRecipe(plan: Plan, recipeId: string, date: DateString): Plan {
  const recipe = plan.days.flatMap((d) => d.recipes).find((r) => r.id === recipeId);
  if (!recipe) return plan;
  const without: Plan = { ...plan, days: plan.days.map((d) => ({ ...d, recipes: d.recipes.filter((r) => r.id !== recipeId) })) };
  const day = Math.max(1, planDayOf(plan, date));
  const days = without.days.some((d) => d.day === day)
    ? without.days.map((d) => (d.day === day ? { ...d, recipes: [...d.recipes, recipe] } : d))
    : [...without.days, { day, recipes: [recipe] }];
  return { ...without, days: tidyDays(days) };
}

/**
 * 「作った」を押したレシピに、献立の印を付けます。
 * 献立から開いたレシピならその id。レシピ画面から作った場合は、献立の中の
 * 同じ料理（まだ作っていない物のうち、いちばん早い日）に印を付けます。
 */
export function markCooked(plan: Plan, recipe: Pick<Recipe, "id" | "name">): Plan {
  const all = plan.days.flatMap((d) => d.recipes);
  let id: string | undefined = all.some((r) => r.id === recipe.id) ? recipe.id : undefined;
  if (!id) {
    const base = recipeBaseId(recipe.id);
    id = all.find((r) => !plan.doneRecipeIds.includes(r.id) && (recipeBaseId(r.id) === base || r.name === recipe.name))?.id;
  }
  if (!id || plan.doneRecipeIds.includes(id)) return plan;
  return { ...plan, doneRecipeIds: [...plan.doneRecipeIds, id] };
}

/** 献立の日の見出し：「今日」「明日」「過ぎた日」 */
export function dayLabel(date: DateString, today: DateString): string {
  const d = diffDays(today, date);
  if (d === 0) return "今日";
  if (d === 1) return "明日";
  if (d < 0) return "過ぎた日";
  return "";
}
