// ============================================================
// 「作った」を押したあとの処理です。
//   1. 使う量の下書きを作る（レシピの量を、在庫の単位に換算して入れておく）
//   2. 確認・修正された量を在庫から引き、「作った」記録を残す
//   3. 余りを整理する（残量の修正、メモ、使い切った物を外す）
// ============================================================

import { markCooked } from "./planSchedule";
import { estimateValue } from "./money";
import { convertAmount, applyUsages, isLeftoverDish, removeItem, roundAmount, type Usage } from "./inventory";
import { sameIngredient } from "./normalize";
import { prioritize } from "./priority";
import { isUntracked } from "./planUtils";
import { newId } from "./ids";
import { logFood } from "./foodLog";
import type { AppData, DateString, Ingredient, Recipe, RecipeIngredient } from "./types";

/** 材料1つ分の「どの在庫から、どれだけ引くか」の下書き */
export interface UsageDraft {
  ingredient: RecipeIngredient;
  /** 名前が合う在庫（使う順） */
  candidates: Ingredient[];
  /** 引く在庫の id。null なら在庫から引かない */
  itemId: string | null;
  /** 引く量（在庫の単位で）。分からなければ null（画面で入力してもらいます） */
  amount: number | null;
  /** 画面に出す補足 */
  hint: string;
}

/**
 * レシピから、在庫から引く量の下書きを作ります。
 * ・調味料など量のない材料は対象外
 * ・名前の合う在庫のうち、期限が近い物を選んでおきます
 * ・単位が違って換算できないときは量を空にして、入力をお願いします
 */
export function draftUsages(recipe: Recipe, items: Ingredient[], today: DateString): UsageDraft[] {
  // 作り置き（料理の残り）は材料として引きません
  const ordered = prioritize(items.filter((x) => x.amount > 0 && !isLeftoverDish(x)), today).map((p) => p.item);
  return recipe.ingredients
    .filter((ing) => !isUntracked(ing))
    .map((ing) => {
      const candidates = ordered.filter((x) => sameIngredient(x.name, ing.name));
      const first = candidates[0];
      if (!first) {
        return { ingredient: ing, candidates, itemId: null, amount: null, hint: "在庫にありません（買って使った場合は、先に在庫へ追加してください）" };
      }
      const converted = ing.amount === null ? null : convertAmount(ing.amount, ing.unit, first.unit);
      if (converted === null) {
        return {
          ingredient: ing,
          candidates,
          itemId: first.id,
          amount: null,
          hint: `レシピは「${ing.amount ?? ""}${ing.unit}」、在庫は「${first.unit}」です。使った量を${first.unit}で入れてください`,
        };
      }
      return {
        ingredient: ing,
        candidates,
        itemId: first.id,
        amount: Math.min(converted, first.amount),
        hint: converted > first.amount ? `レシピの量（${converted}${first.unit}）より在庫が少ないため、在庫の全量にしています` : "",
      };
    });
}

/**
 * 確認済みの量で在庫から引き、作った記録を残し、献立に「作った」印を付けます。
 * 量が空や0の行は引きません。
 * 量が0になった食材は「使い切った」として在庫から外し、記録（使い切り率）に残します。
 * 戻り値の touchedIds は、余りの整理で表示する食材（まだ残っている物）です。
 */
export function applyCook(
  data: AppData,
  recipe: Recipe,
  drafts: { itemId: string | null; amount: number | null }[],
  today: DateString,
): { data: AppData; touchedIds: string[]; usedUp: string[] } {
  const usages: Usage[] = drafts
    .filter((d): d is { itemId: string; amount: number } => d.itemId !== null && d.amount !== null && d.amount > 0)
    .map((d) => ({ itemId: d.itemId, amount: roundAmount(d.amount) }));
  const ids = [...new Set(usages.map((u) => u.itemId))];
  const usedNames = data.items.filter((x) => ids.includes(x.id)).map((x) => x.name);
  // 献立に同じ料理があれば「作った」の印を付けます（レシピ画面から作ったときも）
  const plan = data.plan ? markCooked(data.plan, recipe) : null;
  const after = applyUsages(data.items, usages);
  const emptied = after.filter((x) => ids.includes(x.id) && x.amount <= 0);
  let foodLog = data.foodLog ?? [];
  for (const x of emptied) foodLog = logFood(foodLog, x.name, "used", today, estimateValue(x.name));
  return {
    data: {
      ...data,
      items: after.filter((x) => !emptied.includes(x)),
      history: [
        ...data.history,
        // 記録が増えすぎないよう、残すのは最新の200件までにします
        { id: newId(), date: today, recipeName: recipe.name, ingredients: usedNames.length ? usedNames : recipe.ingredients.map((i) => i.name) },
      ].slice(-200),
      plan,
      foodLog,
    },
    touchedIds: ids.filter((id) => !emptied.some((x) => x.id === id)),
    usedUp: emptied.map((x) => x.name),
  };
}

/** 余りの整理：1つの食材をどうするか */
export interface TidyEdit {
  itemId: string;
  /** 残っている量（直した値） */
  amount: number;
  /** 新しいメモ（変えない場合は元のまま） */
  memo: string;
  /** keep=残す / used=使い切った / wasted=捨てた（どちらも在庫から外します） */
  status: "keep" | "used" | "wasted";
}

/** 余りの整理を反映します。量が0の物は「使い切った」として外します。行方は記録に残します */
export function applyTidy(data: Pick<AppData, "items" | "foodLog">, edits: TidyEdit[], today: DateString): { items: Ingredient[]; foodLog: AppData["foodLog"] } {
  let out = data.items;
  let log = data.foodLog ?? [];
  for (const e of edits) {
    const item = out.find((x) => x.id === e.itemId);
    if (!item) continue;
    if (e.status !== "keep" || e.amount <= 0) {
      out = removeItem(out, e.itemId);
      log =
        e.status === "wasted"
          ? logFood(log, item.name, "wasted", today, estimateValue(item.name, e.amount > 0 ? e.amount : item.amount, item.unit))
          : logFood(log, item.name, "used", today, estimateValue(item.name));
      continue;
    }
    out = out.map((x) => {
      if (x.id !== e.itemId) return x;
      const memo = e.memo.trim();
      return {
        ...x,
        amount: roundAmount(e.amount),
        memo,
        // メモを変えたら「メモを書いた日」を今日にします（冷凍した日などの基準になるため）
        memoOn: memo !== x.memo ? today : x.memoOn,
      };
    });
  }
  return { items: out, foodLog: log };
}
