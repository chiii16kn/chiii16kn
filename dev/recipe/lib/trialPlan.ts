// ============================================================
// お試しモード：見本レシピから、数日分の献立をアプリだけで組み立てます。
//
// 考え方（たとえ話）：
//   冷蔵庫の中身を「コピーした紙の冷蔵庫」に書き写し、
//   1日目に作るレシピを選んだら、その紙から使った分を消していきます。
//   2日目は「残り」で作れるレシピを選ぶ……をくり返すので、
//   余った玉ねぎが後日の料理に回る、という流れが自然にできます。
//
// レシピの点数の付け方：
//   ・在庫にある食材を使うほど加点。期限が近い食材ほど大きく加点
//   ・在庫にない食材（買い足しが必要）は減点
//   ・最近食べていない食材を使うと少し加点
// ============================================================

import { addDays, diffDays } from "./dates";
import { convertAmount, roundAmount } from "./inventory";
import { sameIngredient } from "./normalize";
import { prioritize } from "./priority";
import { avoidedIn, isUntracked } from "./planUtils";
import { SAMPLE_RECIPES } from "./sampleRecipes";
import type { AppData, DateString, Plan, PlanDay, Recipe } from "./types";
import { notRecentlyEaten } from "./history";

export interface TrialOptions {
  /** 何日分の献立にするか（1〜5） */
  days: number;
  /** 1日に何品作るか（1〜2） */
  perDay: number;
  /** 買い足しをしてよいか */
  allowShopping: boolean;
}

/** 「紙の冷蔵庫」の1行 */
interface SimStock {
  name: string;
  amount: number;
  unit: string;
  /** 期限の目安の日付 */
  expiry: DateString;
  /** この献立の中ですでに一部使ったか（「残りを使い切る」の説明用） */
  usedInPlan: boolean;
}

type RecipeBase = Omit<Recipe, "why">;

export function buildTrialPlan(
  data: Pick<AppData, "items" | "settings" | "history" | "buyStats">,
  today: DateString,
  opts: TrialOptions,
  recipes: RecipeBase[] = SAMPLE_RECIPES,
): Plan {
  const days = Math.min(5, Math.max(1, Math.round(opts.days)));
  const perDay = Math.min(2, Math.max(1, Math.round(opts.perDay)));

  // 苦手・アレルギーの食材を含むレシピは、最初から候補に入れません
  const candidates = recipes.filter((r) => avoidedIn(r, data.settings).length === 0);
  const fresh = notRecentlyEaten(data, today);

  const sim: SimStock[] = prioritize(data.items, today)
    .filter((p) => p.item.amount > 0)
    .map((p) => ({ name: p.item.name, amount: p.item.amount, unit: p.item.unit, expiry: p.expiry.date, usedInPlan: false }));

  const chosen = new Set<string>();
  const planDays: PlanDay[] = [];
  const shopping: Plan["shopping"] = [];

  for (let d = 1; d <= days; d++) {
    const dayDate = addDays(today, d - 1);
    const dayRecipes: Recipe[] = [];
    for (let slot = 0; slot < perDay; slot++) {
      let best: { r: RecipeBase; score: number } | null = null;
      for (const r of candidates) {
        if (chosen.has(r.id)) continue;
        const score = scoreRecipe(r, sim, dayDate, opts.allowShopping, fresh);
        if (score === null) continue; // 買い足しなしでは作れない
        if (!best || score > best.score) best = { r, score };
      }
      // 2品目は、在庫を十分に使う物があるときだけ足します
      if (!best || (slot > 0 && best.score < 1)) break;
      chosen.add(best.r.id);
      const why = consume(best.r, sim, dayDate, fresh, shopping);
      dayRecipes.push({ ...best.r, id: `${best.r.id}-d${d}`, why });
    }
    if (dayRecipes.length) planDays.push({ day: d, recipes: dayRecipes });
  }

  const comment =
    planDays.length === 0
      ? opts.allowShopping
        ? "見本のレシピの中に、条件に合うものがありませんでした。"
        : "今の在庫だけで作れる見本のレシピがありませんでした。「買い足しOK」にすると提案できることがあります。"
      : "お試しモードの提案です（アプリに入っている見本のレシピから選んでいます）。";

  return { createdOn: today, source: "trial", days: planDays, shopping, comment, doneRecipeIds: [] };
}

/** 在庫から、その材料に使える行を探します（期限が近い順に並んでいる前提） */
function matchRows(sim: SimStock[], name: string, unit: string): SimStock[] {
  return sim.filter((s) => s.amount > 0 && sameIngredient(s.name, name) && convertAmount(1, s.unit, unit) !== null);
}

/** レシピの点数。買い足しなしで作れない場合は null */
function scoreRecipe(r: RecipeBase, sim: SimStock[], dayDate: DateString, allowShopping: boolean, fresh: string[]): number | null {
  let score = 0;
  for (const ing of r.ingredients) {
    if (isUntracked(ing) || ing.amount === null) continue;
    const rows = matchRows(sim, ing.name, ing.unit);
    const have = rows.reduce((s, x) => s + (convertAmount(x.amount, x.unit, ing.unit) ?? 0), 0);
    const cover = Math.min(1, have / ing.amount);
    if (cover < 1 && !allowShopping) return null;
    if (rows.length) {
      // 期限までの日数（その日から見て）。近いほど重みが大きい：0日→4点、1日→2.5点、3日→1.75点…
      const left = Math.max(0, diffDays(dayDate, rows[0].expiry));
      score += cover * (1 + 3 / (left + 1));
    }
    if (cover < 1) {
      score -= 0.8 * (1 - cover);
      if (fresh.some((f) => sameIngredient(f, ing.name)) && rows.length === 0) score += 0.5;
    }
  }
  return score;
}

/** 選んだレシピの分を「紙の冷蔵庫」から引き、足りない分を買い足しリストに入れます。選んだ理由を返します */
function consume(r: RecipeBase, sim: SimStock[], dayDate: DateString, fresh: string[], shopping: Plan["shopping"]): string {
  const urgent: string[] = [];
  const leftovers: string[] = [];
  const freshUsed: string[] = [];
  for (const ing of r.ingredients) {
    if (isUntracked(ing) || ing.amount === null) continue;
    let need = ing.amount;
    const rows = matchRows(sim, ing.name, ing.unit);
    for (const row of rows) {
      if (need <= 0) break;
      const avail = convertAmount(row.amount, row.unit, ing.unit) ?? 0;
      const take = Math.min(avail, need);
      if (take <= 0) continue;
      if (diffDays(dayDate, row.expiry) <= 2 && !urgent.includes(ing.name)) urgent.push(ing.name);
      if (row.usedInPlan && !leftovers.includes(ing.name)) leftovers.push(ing.name);
      row.amount = roundAmount(row.amount - (convertAmount(take, ing.unit, row.unit) ?? 0));
      row.usedInPlan = true;
      need = roundAmount(need - take);
    }
    if (need > 0) {
      const same = shopping.find((s) => s.unit === ing.unit && sameIngredient(s.name, ing.name));
      if (same) {
        same.amount = roundAmount((same.amount ?? 0) + need);
        if (!same.forRecipe.includes(r.name)) same.forRecipe += `、${r.name}`;
      } else {
        shopping.push({ name: ing.name, amount: need, unit: ing.unit, forRecipe: r.name });
      }
      // 「最近食べていない」と書くのは、在庫になかった（新しく買う）食材だけにします
      if (rows.length === 0 && fresh.some((f) => sameIngredient(f, ing.name))) freshUsed.push(ing.name);
    }
  }
  const parts: string[] = [];
  if (urgent.length) parts.push(`期限が近い${urgent.join("・")}を使います`);
  if (leftovers.length) parts.push(`前の日の残りの${leftovers.join("・")}を使い切ります`);
  if (freshUsed.length) parts.push(`最近食べていない${freshUsed.join("・")}を取り入れます`);
  if (!parts.length) parts.push("今ある食材を活かせるレシピです");
  return parts.join("。") + "。";
}
