// ============================================================
// 「レシピ帳」（保存したレシピ）の処理です。
//   ・お気に入りの付け外し（見本のレシピも、Claude が考えたレシピも保存できます）
//   ・自分のレシピの入力を読み取る（1行に1つの材料・手順）
// 保存したレシピは「お試しで作る」の候補にも入るので、
// Claude の提案で気に入った料理が、次からはアプリだけでも出てくるようになります。
// ============================================================

import { newId } from "./ids";
import { canonicalName } from "./normalize";
import type { Recipe, RecipeIngredient } from "./types";

/** 保存済みか（id か、料理名と材料が同じなら保存済みとみなします） */
export function isSaved(saved: Recipe[], recipe: Pick<Recipe, "id" | "name">): boolean {
  return saved.some((r) => r.id === baseId(recipe.id) || r.name === recipe.name);
}

/** 献立の中のレシピは id の後ろに「-d1」が付いているので、元の id に戻します */
export function baseId(id: string): string {
  return id.replace(/(~\d+)?-d\d+$/, "");
}

/** 保存・保存の取り消しを切り替えます */
export function toggleSaved(saved: Recipe[], recipe: Recipe): Recipe[] {
  if (isSaved(saved, recipe)) return saved.filter((r) => r.id !== baseId(recipe.id) && r.name !== recipe.name);
  return [...saved, { ...recipe, id: baseId(recipe.id), why: "" }];
}

/**
 * 材料1行を読み取ります。
 *   「玉ねぎ 1個」「豚こま肉 200g」「キャベツ 1/4玉」「しょうゆ 大さじ1」「塩こしょう」
 * 数がない行（調味料など）は、量を null（在庫から引かない）にします。
 */
export function parseIngredientLine(line: string): RecipeIngredient | null {
  const t = line.normalize("NFKC").replace(/^[-・*\s]+/, "").trim();
  if (!t) return null;
  // 「大さじ」「小さじ」「少々」「適量」は調味料として扱います
  const spoon = t.match(/^(.+?)\s*((?:大さじ|小さじ|少々|適量|ひとつまみ).*)$/);
  if (spoon) return { name: spoon[1].trim(), amount: null, unit: spoon[2].trim() };
  const m = t.match(/^(.+?)\s*(\d+(?:\.\d+)?)(?:\/(\d+))?\s*([^\d\s]*)$/);
  if (!m) return { name: t, amount: null, unit: "適量" };
  const amount = m[3] ? Number(m[2]) / Number(m[3]) : Number(m[2]);
  if (!Number.isFinite(amount) || amount <= 0) return { name: m[1].trim(), amount: null, unit: "適量" };
  return { name: m[1].trim(), amount: Math.round(amount * 100) / 100, unit: m[4] || "個" };
}

export interface MyRecipeInput {
  name: string;
  minutes: string;
  ingredients: string;
  steps: string;
}

/** 自分のレシピの入力を読み取ります。おかしいところがあれば、分かる言葉で返します */
export function parseMyRecipe(input: MyRecipeInput): { ok: true; recipe: Recipe } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "料理名を入れてください" };
  const ingredients = input.ingredients
    .split(/\n/)
    .map(parseIngredientLine)
    .filter((x): x is RecipeIngredient => x !== null);
  if (ingredients.length === 0) return { ok: false, error: "材料を1行に1つずつ入れてください（例：玉ねぎ 1個）" };
  const steps = input.steps
    .split(/\n/)
    .map((s) => s.replace(/^\s*(\d+[.)．、]|[-・*])\s*/, "").trim())
    .filter(Boolean);
  const minutes = input.minutes.trim() === "" ? null : Number(input.minutes.normalize("NFKC"));
  if (minutes !== null && (!Number.isFinite(minutes) || minutes <= 0 || minutes > 600)) {
    return { ok: false, error: "時間は分で入れてください（例：15）" };
  }
  return {
    ok: true,
    recipe: { id: `my-${newId()}`, name, minutes, ingredients, steps: steps.length ? steps : ["（手順はまだありません）"], why: "" },
  };
}

/** 料理名で同じレシピが保存済みか（二重登録を防ぐため） */
export function hasSameName(saved: Recipe[], name: string): boolean {
  return saved.some((r) => canonicalName(r.name) === canonicalName(name));
}
