// ============================================================
// お試しモード：見本レシピから、数日分の献立をアプリだけで組み立てます。
//
// 考え方（たとえ話）：
//   冷蔵庫の中身を「コピーした紙の冷蔵庫」に書き写し、
//   1日目に作るレシピを選んだら、その紙から使った分を消していきます。
//   2日目は「残り」で作れるレシピを選ぶ……をくり返すので、
//   余った玉ねぎが後日の料理に回る、という流れが自然にできます。
//
// 買い足しは前提です（指示書 2-3）。買った食材も「紙の冷蔵庫」に入れ、
// レシピで使わなかった残り（例：玉ねぎ3個入りのうち2個半）は、後の日のレシピで使い切るようにします。
//
// レシピの点数の付け方：
//   ・在庫にある食材を使うほど加点。「期限が近い × 在庫の何割を使うか」で大きく加点
//     （今日まで→最大8点、あと1日→最大6点…。少しだけ使うより、まとめて使い切るほうが高い）
//   ・在庫にない食材（買い足しが必要）は、少しだけ減点（同じくらいなら、今ある物を使うほうを選ぶため）
//   ・前の日の残り・買い足した物の残りを使うと加点（数日かけて使い切る流れにするため）
//   ・最近作った料理は減点、1日2品なら「主菜＋副菜・汁物」の組み合わせを加点
//   ・ほうれん草→小松菜のような「代わりの食材」は、期限が近いほうを選んで置きかえます
// さらに、早めに使う食材（期限まで2日以内）を使えるレシピがあれば、必ずそこから選びます。
// 目安を過ぎた食材は、安全のため献立に入れません（実物を確かめてから使ってもらいます）。
// ============================================================

import { addDays, diffDays } from "./dates";
import { convertAmount, isLeftoverDish, roundAmount } from "./inventory";
import { sameIngredient } from "./normalize";
import { prioritize } from "./priority";
import { amountToBuy, avoidedIn, isUntracked } from "./planUtils";
import { DEFAULT_DAYS, findFood } from "./foodData";
import { SAMPLE_RECIPES } from "./sampleRecipes";
import { activeServings, scaleRecipe } from "./servings";
import { adaptRecipe, rowsFor, urgencyWeight, type Swap } from "./recipeMatch";
import { notRecentlyEaten, recentMeals } from "./history";
import type { AppData, DateString, Plan, PlanDay, Recipe } from "./types";

export interface TrialOptions {
  /** 何日分の献立にするか（1〜5） */
  days: number;
  /** 1日に何品作るか（1〜2） */
  perDay: number;
  /** 買い足しをしてよいか */
  allowShopping: boolean;
  /** 「作り直す」のとき、前の献立のレシピ（id）。少し点を下げて、別のレシピが出やすくします */
  avoid?: string[];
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
  /** はじめの量（ほんの少しだけ残った物を「必ず使う」に数えないため） */
  orig: number;
  /** この献立のために買い足した物の残りか（「買い足した○○の残りを使います」の説明用） */
  bought?: boolean;
}

/** 買い足し1品あたりの減点（足りない割合をかけます）。小さめにして、買い足しを前提にします */
const SHOP_PENALTY = 0.6;
/** 前の日の残り・買い足した物の残りを使うときの加点 */
const LEFTOVER_BONUS = 1;

type RecipeBase = Omit<Recipe, "why">;

/** お試しの献立に使うレシピの候補：見本＋保存したレシピ（同じ id は1つに）。量は servings 人分にそろえます */
export function trialCandidates(saved: Recipe[] = [], servings = 1): RecipeBase[] {
  const out: RecipeBase[] = [...SAMPLE_RECIPES];
  for (const r of saved) {
    if (!out.some((x) => x.id === r.id) && r.ingredients.some((i) => !isUntracked(i))) out.push(r);
  }
  return out.map((r) => scaleRecipe(r, servings));
}

export function buildTrialPlan(
  data: Pick<AppData, "items" | "settings" | "history" | "buyStats"> & { saved?: Recipe[] },
  today: DateString,
  opts: TrialOptions,
  recipes: RecipeBase[] = trialCandidates(data.saved, activeServings(data.settings)),
): Plan {
  const days = Math.min(5, Math.max(1, Math.round(opts.days)));
  const perDay = Math.min(2, Math.max(1, Math.round(opts.perDay)));
  // 苦手・アレルギーの食材を含むレシピは、最初から候補に入れません
  const candidates = recipes.filter((r) => avoidedIn(r, data.settings).length === 0);
  const fresh = notRecentlyEaten(data, today);
  const recentNames = recentMeals(data.history, today, 3).map((m) => m.recipeName);

  const ordered = prioritize(data.items, today).filter((p) => p.item.amount > 0);
  const expired = ordered.filter((p) => p.daysLeft < 0).map((p) => p.item.name);
  const sim: SimStock[] = ordered
    // 作り置き（料理の残り）は材料にしないので外します
    .filter((p) => p.daysLeft >= 0 && !isLeftoverDish(p.item))
    .map((p) => ({ name: p.item.name, amount: p.item.amount, unit: p.item.unit, expiry: p.expiry.date, usedInPlan: false, orig: p.item.amount }));

  const chosen = new Set<string>();
  const planDays: PlanDay[] = [];
  const shopping: Plan["shopping"] = [];

  for (let d = 1; d <= days; d++) {
    const dayDate = addDays(today, d - 1);
    const dayRecipes: Recipe[] = [];
    // この日に使える在庫：期限の目安がこの日より前に来る物は、もう使いません
    // （1日目に残った物を、期限を過ぎた3日目に使う、ということがないように）
    const usable = sim.filter((x) => x.expiry >= dayDate);
    for (let slot = 0; slot < perDay; slot++) {
      // 「必ず使う」食材：その日から見て期限まで2日以内で、まだ2割以上残っている物
      const must = usable.filter((x) => x.amount > 0 && x.amount >= x.orig * 0.2 && diffDays(dayDate, x.expiry) <= 2);
      type Pick = { r: RecipeBase; swaps: Swap[]; score: number; urgency: number };
      let best: Pick | null = null;
      let bestMust: Pick | null = null;
      for (const base of candidates) {
        if (chosen.has(base.id)) continue;
        const { recipe: r, swaps } = adaptRecipe(base, usable);
        let score = scoreRecipe(r, usable, dayDate, opts.allowShopping, fresh);
        if (score === null) continue; // 買い足しなしでは作れない
        if (recentNames.includes(r.name)) score -= 1.5;
        if (opts.avoid?.includes(base.id)) score -= 2;
        if (slot > 0) score += kindBonus(dayRecipes[0].kind, r.kind);
        // 急ぎ具合：「必ず使う」食材1つごとに、今日まで＝6、明日まで＝4、あさってまで＝2。
        // まだ献立で使っていない物は＋1（同じ食材ばかり続けて、別の急ぐ食材を余らせないため）。
        // いちばん急ぐ物を最優先し、同じなら急ぐ食材をたくさん使うレシピを先にします。
        let top = 0;
        let sum = 0;
        for (const i of r.ingredients) {
          if (isUntracked(i)) continue;
          let w = 0;
          for (const row of rowsFor(must, i.name, i.unit)) w = Math.max(w, (3 - diffDays(dayDate, row.expiry)) * 2 + (row.usedInPlan ? 0 : 1));
          top = Math.max(top, w);
          sum += w;
        }
        const urgency = top * 100 + sum;
        const pick = { r, swaps, score, urgency };
        if (!best || score > best.score) best = pick;
        // 早めに使う食材を使うレシピの中では、期限がいちばん近い食材を使う物を先に、同じなら点数の高い物
        if (urgency > 0 && (!bestMust || urgency > bestMust.urgency || (urgency === bestMust.urgency && score > bestMust.score))) bestMust = pick;
      }
      // 早めに使う食材を使えるレシピがあれば、点数に関係なくそちらを優先します（使い忘れを防ぐため）
      if (bestMust) best = bestMust;
      // 2品目は、在庫を十分に使う物（または早めに使う食材を使う物）があるときだけ足します
      if (!best || (slot > 0 && best.score < 1 && best !== bestMust)) break;
      chosen.add(best.r.id);
      const why = consume(best.r, usable, dayDate, fresh, shopping, best.swaps, (row) => {
        // 買い足した物の残りは、この日の2品目からも、次の日からも使えるようにします
        sim.push(row);
        usable.push(row);
      });
      dayRecipes.push({ ...best.r, id: `${best.r.id}-d${d}`, why });
    }
    if (dayRecipes.length) planDays.push({ day: d, recipes: dayRecipes });
  }

  const notes: string[] = [];
  if (planDays.length === 0) {
    notes.push(
      opts.allowShopping
        ? "見本のレシピの中に、条件に合うものがありませんでした。"
        : "今の在庫だけで作れる見本のレシピがありませんでした。「買い物してもいい」にすると提案できることがあります。",
    );
  } else {
    notes.push("アプリに入っている見本のレシピから、期限が近い食材を先に使うように選びました。");
  }
  // 献立に入れられなかった「早めに使う」食材（今日から2日以内が期限で、献立で使わなかった物）と、その理由
  const leftUrgent = [...new Set(sim.filter((x) => !x.usedInPlan && diffDays(today, x.expiry) <= 2).map((x) => x.name))];
  if (planDays.length > 0 && leftUrgent.length) {
    const tips = [perDay < 2 ? "「1日の品数」を2品にする" : "", !opts.allowShopping ? "「買い物してもいい」にする" : ""].filter(Boolean);
    notes.push(
      `${leftUrgent.join("・")}は、期限が近い食材が多く、この献立には入れられませんでした。` +
        (tips.length ? `${tips.join("か、")}と入ることがあります。` : "レシピ画面で使い道を探せます。"),
    );
  }
  if (expired.length) {
    notes.push(`目安を過ぎた${[...new Set(expired)].join("・")}は献立に入れていません。見た目・においを確かめてから使ってください。`);
  }
  return { createdOn: today, source: "trial", days: planDays, shopping, comment: notes.join(""), doneRecipeIds: [] };
}

/** 1日2品のとき、主菜（主食）と副菜・汁物の組み合わせを優先します */
function kindBonus(first: Recipe["kind"], second: Recipe["kind"]): number {
  if (!first || !second) return 0;
  const heavy = (k: string) => k === "主菜" || k === "主食";
  if (heavy(first) && heavy(second)) return -2;
  if (heavy(first) !== heavy(second)) return 1;
  return first === second ? -1 : 0;
}

/** レシピの点数。買い足しなしで作れない場合は null */
function scoreRecipe(r: RecipeBase, sim: SimStock[], dayDate: DateString, allowShopping: boolean, fresh: string[]): number | null {
  let score = 0;
  for (const ing of r.ingredients) {
    if (isUntracked(ing) || ing.amount === null) continue;
    const rows = rowsFor(sim, ing.name, ing.unit);
    const have = rows.reduce((s, x) => s + (convertAmount(x.amount, x.unit, ing.unit) ?? 0), 0);
    const cover = Math.min(1, have / ing.amount);
    if (cover < 1 && !allowShopping) return null;
    if (rows.length) {
      const left = Math.max(0, diffDays(dayDate, rows[0].expiry));
      // 在庫の何割を使うか × 急ぎ具合。期限が近い物を「たくさん」使うほど高い点になります
      // （ほんの少しだけ使うレシピを何品も並べるより、まとめて使い切るほうを選ぶため）
      score += cover * (1 + urgencyWeight(left) * Math.sqrt(Math.min(1, ing.amount / Math.max(have, 0.0001))));
      // 前の日の残り・買い足した物の残りを使い切れるなら加点
      if (rows[0].usedInPlan) score += LEFTOVER_BONUS;
    }
    if (cover < 1) {
      score -= SHOP_PENALTY * (1 - cover);
      if (fresh.some((f) => sameIngredient(f, ing.name)) && rows.length === 0) score += 0.5;
    }
  }
  return score;
}

/** 選んだレシピの分を「紙の冷蔵庫」から引き、足りない分を買い足しリストに入れます。選んだ理由を返します */
function consume(
  r: RecipeBase,
  sim: SimStock[],
  dayDate: DateString,
  fresh: string[],
  shopping: Plan["shopping"],
  swaps: Swap[],
  onBuy: (row: SimStock) => void,
): string {
  const urgent: string[] = [];
  const leftovers: string[] = [];
  const boughtLeft: string[] = [];
  const freshUsed: string[] = [];
  for (const ing of r.ingredients) {
    if (isUntracked(ing) || ing.amount === null) continue;
    let need = ing.amount;
    const rows = rowsFor(sim, ing.name, ing.unit);
    for (const row of rows) {
      if (need <= 0) break;
      const avail = convertAmount(row.amount, row.unit, ing.unit) ?? 0;
      const take = Math.min(avail, need);
      if (take <= 0) continue;
      if (diffDays(dayDate, row.expiry) <= 2 && !urgent.includes(ing.name)) urgent.push(ing.name);
      if (row.bought) {
        if (!boughtLeft.includes(ing.name)) boughtLeft.push(ing.name);
      } else if (row.usedInPlan && !leftovers.includes(ing.name)) leftovers.push(ing.name);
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
      // 買う量（例：玉ねぎ0.5個 → 3個入り1袋）のうち、使わない残りを紙の冷蔵庫に入れます
      const buy = amountToBuy(ing.name, need, ing.unit);
      const needInBuyUnit = convertAmount(need, ing.unit, buy.unit);
      if (needInBuyUnit !== null && buy.amount - needInBuyUnit > 0) {
        onBuy({
          name: ing.name,
          amount: roundAmount(buy.amount - needInBuyUnit),
          unit: buy.unit,
          expiry: addDays(dayDate, findFood(ing.name)?.days ?? DEFAULT_DAYS),
          usedInPlan: true,
          orig: buy.amount,
          bought: true,
        });
      }
    }
  }
  const parts: string[] = [];
  if (urgent.length) parts.push(`期限が近い${urgent.join("・")}を使います`);
  if (leftovers.length) parts.push(`前の日の残りの${leftovers.join("・")}を使い切ります`);
  if (boughtLeft.length) parts.push(`前に買い足した${boughtLeft.join("・")}の残りを使います`);
  if (swaps.length) parts.push(swaps.map((s) => `${s.from}の代わりに${s.to}を使います`).join("。"));
  if (freshUsed.length) parts.push(`最近食べていない${freshUsed.join("・")}を取り入れます`);
  if (!parts.length) parts.push("今ある食材を活かせるレシピです");
  return parts.join("。") + "。";
}
