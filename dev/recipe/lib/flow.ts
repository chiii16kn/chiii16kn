// ============================================================
// 使う流れの「段階」をまとめたファイルです。
//
//   ① 冷蔵庫（食材を入れる）→ ② ごはんを決める → ③ 買い物 → ④ 作る → ⑤ 余りの整理
//
// 画面の上の「段階の帯」と、ホームの「続きから」に使います。
// たとえるなら、本にはさむ「しおり」です。途中でアプリを閉じても、
// しおり（今の段階）を端末に残しておけば、次に開いたとき続きのページに戻れます。
// ============================================================

import { addDays } from "./dates";
import type { AppData, DateString, FlowState, FlowStep, Plan, Recipe } from "./types";

/** 段階の帯に出す順番と名前（狭いiPhoneでも1行に収まるよう短く） */
export const STEPS: { step: FlowStep; label: string }[] = [
  { step: "add", label: "冷蔵庫" },
  { step: "decide", label: "決める" },
  { step: "shop", label: "買い物" },
  { step: "cook", label: "作る" },
  { step: "tidy", label: "整理" },
];

/** 今の段階を書き換えます（レシピが決まっていれば一緒に覚えます） */
export function withFlow(
  d: AppData,
  step: FlowStep,
  today: DateString,
  recipe: Pick<Recipe, "id" | "name"> | null = null,
  itemIds: string[] = [],
): AppData {
  const flow: FlowState = { step, recipeId: recipe?.id ?? null, recipeName: recipe?.name ?? null, itemIds, on: today };
  return { ...d, flow };
}

/** 流れを最後まで終えたら、しおりを外します */
export function endFlow(d: AppData): AppData {
  return { ...d, flow: null };
}

/** 献立の中から、id でレシピを探します */
export function findPlanRecipe(plan: Plan | null, id: string | null): Recipe | null {
  if (!plan || !id) return null;
  for (const d of plan.days) {
    const r = d.recipes.find((x) => x.id === id);
    if (r) return r;
  }
  return null;
}

/** 「作る」画面のアドレス */
export function cookHref(recipeId: string, step?: "tidy"): string {
  return `/cook?id=${encodeURIComponent(recipeId)}${step ? `&step=${step}` : ""}`;
}

export interface Resume {
  step: FlowStep;
  href: string;
  label: string;
}

/**
 * ホームに出す「続きから」。
 * 買い物・作る・整理の途中だけ出します（「冷蔵庫」「決める」はホームの大きなボタンから始められるため）。
 * 3日以上前のしおり、献立から消えたレシピ、もう作ったレシピの続きは出しません。
 */
export function resumeOf(data: Pick<AppData, "flow" | "plan" | "shopping" | "items">, today: DateString): Resume | null {
  const f = data.flow;
  if (!f || f.on < addDays(today, -2)) return null;
  const name = f.recipeName ?? "ごはん";
  if (f.step === "tidy") {
    // 整理する食材がもう冷蔵庫に無ければ、続きは要りません
    if (!f.recipeId || !f.itemIds.some((id) => data.items.some((x) => x.id === id && x.amount > 0))) return null;
    return { step: "tidy", href: cookHref(f.recipeId, "tidy"), label: `「${name}」の余りを整理する` };
  }
  const recipe = findPlanRecipe(data.plan, f.recipeId);
  if (f.step === "shop") {
    if (!data.shopping.some((s) => !s.checked)) return null;
    return { step: "shop", href: "/shopping", label: recipe ? `「${recipe.name}」の材料を買う` : "買い物リストの物を買う" };
  }
  if (f.step === "cook") {
    if (!recipe || data.plan?.doneRecipeIds.includes(recipe.id)) return null;
    return { step: "cook", href: cookHref(recipe.id), label: `「${recipe.name}」を作る` };
  }
  return null;
}
