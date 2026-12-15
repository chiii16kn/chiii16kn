// ============================================================
// 献立の質（早めに使う食材を必ず使うか）と、新しい機能のテストです。
//   ・代わりの食材への置きかえ（ほうれん草 → 小松菜）
//   ・早めに使う食材が献立に入っていないときの知らせ
//   ・記録（使い切り率・連続日数・バッジ）
//   ・カレンダーのファイル
//   ・自分のレシピの読み取り・保存
// ============================================================

import { describe, expect, it } from "vitest";
import { FOOD_TABLE } from "@/lib/foodData";
import { createItem } from "@/lib/inventory";
import { emptyData, importData, sanitizeData } from "@/lib/storage";
import { buildTrialPlan, trialCandidates } from "@/lib/trialPlan";
import { sameIngredient } from "@/lib/normalize";
import { SAMPLE_RECIPES } from "@/lib/sampleRecipes";
import { adaptRecipe, altAmount, matchRecipe, recipeUses } from "@/lib/recipeMatch";
import { allRecipes, amountToBuy, nextRecipe, unusedUrgent } from "@/lib/planUtils";
import { badges, bestStreak, cookStreak, logFood, monthStats } from "@/lib/foodLog";
import { buildExpiryCalendar } from "@/lib/calendar";
import { baseId, isSaved, parseIngredientLine, parseMyRecipe, toggleSaved } from "@/lib/myRecipes";
import { buildRecipePrompt } from "@/lib/prompts";
import type { AppData, Ingredient, Recipe } from "@/lib/types";

const TODAY = "2026-12-15";

/** 期限まであと daysLeft 日の食材を作ります */
function stock(name: string, amount: number, unit: string, daysLeft: number): Ingredient {
  return { ...createItem({ name, amount, unit, purchasedOn: TODAY }), baseDays: Math.max(0, daysLeft), baseDaysSource: "manual" as const, ...(daysLeft < 0 ? { purchasedOn: "2026-12-10", baseDays: 5 + daysLeft } : {}) };
}

const withItems = (items: Ingredient[], over: Partial<AppData> = {}): AppData => ({ ...emptyData(), items, ...over });

const usesIn = (recipes: Recipe[], name: string) => recipes.some((r) => r.ingredients.some((i) => sameIngredient(i.name, name)));

describe("早めに使う食材を、献立で必ず使う", () => {
  it("小松菜（あと1日）がある冷蔵庫では、1日目か2日目に小松菜を使う（報告された不具合の再現）", () => {
    const d = withItems([
      stock("小松菜", 1, "束", 1),
      stock("キャベツ", 1, "玉", 5),
      stock("ピーマン", 4, "個", 5),
      stock("玉ねぎ", 3, "個", 12),
      stock("にんじん", 2, "本", 6),
      stock("卵", 10, "個", 12),
    ]);
    for (const perDay of [1, 2]) {
      const plan = buildTrialPlan(d, TODAY, { days: 3, perDay, allowShopping: true });
      const firstTwo = plan.days.slice(0, 2).flatMap((x) => x.recipes);
      expect(usesIn(firstTwo, "小松菜")).toBe(true);
      expect(unusedUrgent(plan, d.items, TODAY)).toEqual([]);
    }
  });

  it("食材表の生鮮食材は、それ1つだけが傷みそうなとき、必ずそれを使う献立になる", () => {
    const seasonings = ["生姜", "にんにく"];
    const missed: string[] = [];
    for (const f of FOOD_TABLE) {
      if (seasonings.includes(f.name)) continue;
      const plan = buildTrialPlan(withItems([stock(f.name, f.amount, f.unit, 1)]), TODAY, { days: 1, perDay: 1, allowShopping: true });
      if (!usesIn(allRecipes(plan), f.name)) missed.push(f.name);
    }
    expect(missed).toEqual([]);
  });

  it("目安を過ぎた食材は献立に入れず、理由を書く", () => {
    const d = withItems([stock("豚こま肉", 200, "g", -1), stock("キャベツ", 1, "玉", 4)]);
    const plan = buildTrialPlan(d, TODAY, { days: 2, perDay: 1, allowShopping: false });
    // 豚こま肉は在庫から使わない（買い足しなしなので、豚こま肉のレシピは選ばれない）
    expect(usesIn(allRecipes(plan), "豚こま肉")).toBe(false);
    expect(plan.comment).toContain("目安を過ぎた豚こま肉");
  });

  it("買い物なしのときは、在庫と調味料だけで作れるレシピだけになる", () => {
    const d = withItems([stock("卵", 4, "個", 10), stock("ねぎ", 1, "本", 4), stock("豆腐", 1, "丁", 2)]);
    const plan = buildTrialPlan(d, TODAY, { days: 3, perDay: 2, allowShopping: false });
    expect(plan.shopping).toEqual([]);
    expect(allRecipes(plan).length).toBeGreaterThan(0);
  });

  it("どんな冷蔵庫でも：同じ料理を2回出さず、アレルギーの食材を使わず、買う量は正の数", { timeout: 60000 }, () => {
    // 乱数の種を決めて、いろいろな冷蔵庫を作って確かめます（毎回同じ結果になるように）
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 60; n++) {
      const foods = FOOD_TABLE.filter(() => rand() < 0.2);
      const items = foods.map((f) => stock(f.name, f.amount, f.unit, Math.floor(rand() * 8) - 1));
      const d = withItems(items, { settings: { allergies: ["卵"], dislikes: ["なす"] } });
      const plan = buildTrialPlan(d, TODAY, { days: 1 + Math.floor(rand() * 5), perDay: 1 + Math.floor(rand() * 2), allowShopping: rand() < 0.7 });
      const recipes = allRecipes(plan);
      const ids = recipes.map((r) => baseId(r.id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(usesIn(recipes, "卵")).toBe(false);
      expect(usesIn(recipes, "なす")).toBe(false);
      for (const s of plan.shopping) expect(s.amount ?? 1).toBeGreaterThan(0);
      // 目安を過ぎた物は在庫から使わない：過ぎた食材を使うなら、買い足しリストに入っているはず
      for (const x of items.filter((i) => i.purchasedOn === "2026-12-10" && i.baseDays < 5)) {
        if (usesIn(recipes, x.name) && !items.some((y) => y !== x && sameIngredient(y.name, x.name))) {
          expect(plan.shopping.some((s) => sameIngredient(s.name, x.name))).toBe(true);
        }
      }
    }
  });
});

describe("食材名の比べ方", () => {
  it("「しょうゆ・みりん・ごま油」に「りんご」は含まれない（区切りごとに比べる）", () => {
    expect(sameIngredient("りんご", "しょうゆ・みりん・ごま油")).toBe(false);
    expect(sameIngredient("ごま", "しょうゆ・みりん・ごま油")).toBe(true);
    expect(sameIngredient("卵", "卵・砂糖")).toBe(true);
    expect(sameIngredient("えび", "むきえび")).toBe(true);
    expect(sameIngredient("ねぎ", "玉ねぎ")).toBe(false);
  });
});

describe("代わりの食材", () => {
  const ohitashi = SAMPLE_RECIPES.find((r) => r.id === "ohitashi")!;
  it("ほうれん草がなく小松菜があれば、小松菜のおひたしになる（名前と作り方も）", () => {
    const { recipe, swaps } = adaptRecipe(ohitashi, [{ name: "小松菜", amount: 1, unit: "束", expiry: "2026-12-16" }]);
    expect(recipe.name).toBe("小松菜のおひたし");
    expect(recipe.steps.join("")).toContain("小松菜を1分ゆでて");
    expect(swaps).toEqual([{ from: "ほうれん草", to: "小松菜" }]);
  });
  it("両方あれば、期限が近いほうを使う", () => {
    const rows = [
      { name: "小松菜", amount: 1, unit: "束", expiry: "2026-12-16" },
      { name: "ほうれん草", amount: 1, unit: "束", expiry: "2026-12-20" },
    ];
    expect(adaptRecipe(ohitashi, rows).recipe.name).toBe("小松菜のおひたし");
    expect(adaptRecipe(ohitashi, [...rows].reverse().map((r, i) => ({ ...r, expiry: i === 0 ? "2026-12-15" : "2026-12-25" }))).recipe.name).toBe("ほうれん草のおひたし");
  });
  it("どれも在庫になければ元のまま", () => {
    expect(adaptRecipe(ohitashi, []).recipe).toBe(ohitashi);
  });
  it("単位が違う食材への置きかえは、よく買う量の割合で合わせる", () => {
    expect(altAmount({ name: "しめじ", amount: 0.5, unit: "袋" }, "まいたけ", "パック")).toEqual({ amount: 0.5, unit: "パック" });
    expect(altAmount({ name: "豚こま肉", amount: 100, unit: "g" }, "鶏もも肉", "g")).toEqual({ amount: 100, unit: "g" });
  });
  it("1つのレシピで同じ食材を2回選ばない", () => {
    const r = SAMPLE_RECIPES.find((x) => x.id === "mushroom-butter")!;
    const { recipe } = adaptRecipe(r, [{ name: "まいたけ", amount: 1, unit: "パック", expiry: "2026-12-16" }]);
    const names = recipe.ingredients.filter((i) => i.amount !== null).map((i) => i.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("まいたけ");
  });
  it("代わりも含めて、その食材を使うレシピか分かる", () => {
    expect(recipeUses(ohitashi, "チンゲン菜")).toBe(true);
    expect(recipeUses(ohitashi, "キャベツ")).toBe(false);
  });
  it("見本のレシピは80品近くあり、id が重ならない", () => {
    const ids = SAMPLE_RECIPES.map((r) => r.id);
    expect(ids.length).toBeGreaterThanOrEqual(75);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of SAMPLE_RECIPES) {
      expect(r.steps.length).toBeGreaterThan(0);
      expect(r.kind).toBeTruthy();
    }
  });
});

describe("在庫との突き合わせ・買う量", () => {
  it("早めに使う食材を使うレシピほど点数が高い", () => {
    const rows = [
      { name: "小松菜", amount: 1, unit: "束", expiry: "2026-12-16" },
      { name: "卵", amount: 6, unit: "個", expiry: "2026-12-28" },
    ];
    const goma = matchRecipe(SAMPLE_RECIPES.find((r) => r.id === "goma-ae")!, rows, TODAY);
    const tama = matchRecipe(SAMPLE_RECIPES.find((r) => r.id === "tamagoyaki")!, rows, TODAY);
    expect(goma.score).toBeGreaterThan(tama.score);
    expect(goma.urgentUsed).toEqual(["小松菜"]);
    expect(tama.have).toBe(1);
  });
  it("0.8本のような量は、買える数（1本）に切り上げる", () => {
    expect(amountToBuy("謎の野菜", 0.8, "本")).toEqual({ amount: 1, unit: "本" });
    expect(amountToBuy("キャベツ", 0.25, "玉")).toEqual({ amount: 1, unit: "玉" });
    expect(amountToBuy("豚こま肉", 350, "g")).toEqual({ amount: 350, unit: "g" });
  });
  it("Claude の献立でも、早めに使う食材が入っていなければ知らせる", () => {
    const items = [stock("小松菜", 1, "束", 1), stock("玉ねぎ", 2, "個", 10), stock("もやし", 200, "g", -1)];
    const plan = {
      createdOn: TODAY,
      source: "claude" as const,
      days: [{ day: 1, recipes: [{ id: "a", name: "オニオンスープ", minutes: 10, ingredients: [{ name: "玉ねぎ", amount: 1, unit: "個" }], steps: ["煮る"], why: "" }] }],
      shopping: [],
      comment: "",
      doneRecipeIds: [],
    };
    // 過ぎたもやしは「先に確かめて」なので、ここには出しません
    expect(unusedUrgent(plan, items, TODAY)).toEqual(["小松菜"]);
    // 作り終えたレシピの食材は「使った」扱いにしない
    expect(unusedUrgent({ ...plan, doneRecipeIds: ["a"] }, [stock("玉ねぎ", 2, "個", 1)], TODAY)).toEqual(["玉ねぎ"]);
  });
  it("Claude への依頼文に「必ず使う」「使わない」を書く", () => {
    const d = withItems([stock("小松菜", 1, "束", 1), stock("鶏もも肉", 300, "g", -2), stock("玉ねぎ", 2, "個", 10)]);
    const text = buildRecipePrompt(d, TODAY, { days: 3, perDay: 1, allowShopping: true, extra: "" });
    expect(text).toMatch(/【必ず使う：期限が近い】小松菜/);
    expect(text).toMatch(/小松菜（2日目＝12\/16\(水\)までに）/); // 何日目までに使うかも書く
    expect(text).toMatch(/【使わない：目安を過ぎている】鶏もも肉/);
    expect(text).not.toMatch(/必ず使う[^\n]*玉ねぎ/);
  });
});

describe("記録（使い切り率・連続日数・バッジ）", () => {
  it("今月の使い切り率と作った回数を数える", () => {
    let log = logFood([], "小松菜", "used", "2026-12-10");
    log = logFood(log, "もやし", "wasted", "2026-12-11");
    log = logFood(log, "玉ねぎ", "used", "2026-12-12");
    log = logFood(log, "古い物", "wasted", "2026-11-30"); // 先月なので数えない
    const history = [
      { id: "1", date: "2026-12-14", recipeName: "A", ingredients: [] },
      { id: "2", date: "2026-12-13", recipeName: "B", ingredients: [] },
      { id: "3", date: "2026-11-01", recipeName: "C", ingredients: [] },
    ];
    const s = monthStats({ history, foodLog: log }, TODAY);
    expect(s).toEqual({ cooked: 2, used: 2, wasted: 1, rate: 67, streak: 2 });
  });
  it("記録がないときの率は null（0%と出して落ち込ませない）", () => {
    expect(monthStats({ history: [], foodLog: [] }, TODAY).rate).toBeNull();
  });
  it("連続日数：今日まだでも昨日まで続いていれば数え、途切れたら0", () => {
    expect(cookStreak(["2026-12-14", "2026-12-13", "2026-12-11"], TODAY)).toBe(2);
    expect(cookStreak(["2026-12-15", "2026-12-14"], TODAY)).toBe(2);
    expect(cookStreak(["2026-12-12"], TODAY)).toBe(0);
    expect(bestStreak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05", "2026-12-03"])).toBe(3);
  });
  it("バッジ：はじめての自炊・レシピ帳デビュー", () => {
    const b = badges({ history: [{ id: "1", date: TODAY, recipeName: "A", ingredients: [] }], foodLog: [], saved: [] }, TODAY);
    expect(b.find((x) => x.id === "first")!.got).toBe(true);
    expect(b.find((x) => x.id === "saver")!.got).toBe(false);
  });
  it("記録は最新の500件まで", () => {
    let log = logFood([], "x", "used", TODAY);
    for (let i = 0; i < 520; i++) log = logFood(log, `x${i}`, "used", TODAY);
    expect(log).toHaveLength(500);
    expect(log[499].name).toBe("x519");
  });
});

describe("カレンダー（.ics）", () => {
  it("期限の日ごとに1件、前日の朝に知らせる予定を作る", () => {
    const items = [stock("小松菜", 1, "束", 1), stock("もやし", 200, "g", 1), stock("玉ねぎ", 3, "個", 30), stock("豆腐", 1, "丁", -1)];
    const { text, count } = buildExpiryCalendar(items, TODAY);
    expect(count).toBe(1); // 玉ねぎ（30日先）と過ぎた豆腐は入れない
    expect(text).toContain("DTSTART;VALUE=DATE:20261216");
    expect(text).toMatch(/SUMMARY:🧊 (小松菜・もやし|もやし・小松菜)の期限の目安/);
    expect(text).toContain("TRIGGER:-PT15H");
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  });
  it("何もないときは予定0件", () => {
    expect(buildExpiryCalendar([], TODAY).count).toBe(0);
  });
});

describe("レシピ帳（保存・自分のレシピ）", () => {
  it("材料の1行を読み取る", () => {
    expect(parseIngredientLine("玉ねぎ 1個")).toEqual({ name: "玉ねぎ", amount: 1, unit: "個" });
    expect(parseIngredientLine("キャベツ 1/4玉")).toEqual({ name: "キャベツ", amount: 0.25, unit: "玉" });
    expect(parseIngredientLine("・豚こま肉　２００ｇ")).toEqual({ name: "豚こま肉", amount: 200, unit: "g" });
    expect(parseIngredientLine("しょうゆ 大さじ1")).toEqual({ name: "しょうゆ", amount: null, unit: "大さじ1" });
    expect(parseIngredientLine("塩こしょう")).toEqual({ name: "塩こしょう", amount: null, unit: "適量" });
    expect(parseIngredientLine("卵 2")).toEqual({ name: "卵", amount: 2, unit: "個" });
    expect(parseIngredientLine("  ")).toBeNull();
  });
  it("自分のレシピを読み取り、足りない入力は分かる言葉で知らせる", () => {
    const ok = parseMyRecipe({ name: "母の味噌汁", minutes: "10", ingredients: "大根 0.1本\n味噌 大さじ1", steps: "1. 切る\n2. 煮る" });
    expect(ok.ok && ok.recipe.steps).toEqual(["切る", "煮る"]);
    expect(ok.ok && ok.recipe.id.startsWith("my-")).toBe(true);
    expect(parseMyRecipe({ name: "", minutes: "", ingredients: "a", steps: "" })).toEqual({ ok: false, error: "料理名を入れてください" });
    expect(parseMyRecipe({ name: "x", minutes: "", ingredients: "", steps: "" }).ok).toBe(false);
    expect(parseMyRecipe({ name: "x", minutes: "abc", ingredients: "a", steps: "" }).ok).toBe(false);
  });
  it("献立の中のレシピ（id に -d1 付き）も、保存・取り消しできる", () => {
    const r: Recipe = { id: "goma-ae-d2", name: "小松菜のごま和え", minutes: 8, ingredients: [], steps: [], why: "期限が近い…" };
    const saved = toggleSaved([], r);
    expect(saved[0].id).toBe("goma-ae");
    expect(saved[0].why).toBe("");
    expect(isSaved(saved, r)).toBe(true);
    expect(toggleSaved(saved, r)).toEqual([]);
  });
  it("保存したレシピは、お試しの献立の候補にも入る", () => {
    const mine: Recipe = { id: "my-1", name: "れんこんチップス", minutes: 10, ingredients: [{ name: "れんこん", amount: 1, unit: "節" }], steps: ["揚げ焼き"], why: "", kind: "副菜" };
    const d = withItems([stock("れんこん", 1, "節", 0)], { saved: [mine] });
    const plan = buildTrialPlan(d, TODAY, { days: 1, perDay: 1, allowShopping: false });
    expect(allRecipes(plan)[0].name).toBe("れんこんチップス");
  });
});

describe("古いデータ・バックアップとの互換", () => {
  it("保存したレシピ・記録の無い古いデータでも読み込める", () => {
    const d = sanitizeData({ version: 1, items: [], settings: {}, history: [] });
    expect(d.saved).toEqual([]);
    expect(d.foodLog).toEqual([]);
  });
  it("壊れたレシピ・記録は捨て、使える物だけ残す", () => {
    const d = sanitizeData({
      items: [],
      saved: [{ name: "" }, { name: "A", ingredients: [{ name: "卵", amount: -1, unit: "個" }, { name: "" }], steps: [1, "焼く"], kind: "謎" }],
      foodLog: [{ date: "2026-12-01", name: "x", kind: "used" }, { date: "bad", name: "y", kind: "used" }, { date: "2026-12-01", name: "z", kind: "eaten" }],
    });
    expect(d.saved).toHaveLength(1);
    expect(d.saved[0].ingredients).toEqual([{ name: "卵", amount: null, unit: "個" }]);
    expect(d.saved[0].steps).toEqual(["焼く"]);
    expect(d.saved[0].kind).toBeUndefined();
    expect(d.foodLog.map((e) => e.name)).toEqual(["x"]);
  });
  it("バックアップの書き出し→読み込みで、保存したレシピも戻る", () => {
    const r = importData(JSON.stringify({ data: { ...emptyData(), saved: [{ id: "a", name: "A", ingredients: [], steps: ["x"], why: "", minutes: 5 }] } }));
    expect(r.ok && r.data.saved[0].name).toBe("A");
  });
});

// ------------------------------------------------------------
// 1回目の見直しで足した機能
// ------------------------------------------------------------
import { fmtAmount, fmtNumber } from "@/lib/amount";
import { searchCatalog } from "@/lib/quickAdd";
import { findStock, isLeftoverDish, leftoverDish } from "@/lib/inventory";
import { draftUsages } from "@/lib/cook";
import { prioritize } from "@/lib/priority";

describe("量の表示", () => {
  it("1/2 のような分数で見せる", () => {
    expect(fmtAmount(0.5, "本")).toBe("1/2本");
    expect(fmtAmount(1.5, "玉")).toBe("1と1/2玉");
    expect(fmtAmount(0.3333, "個")).toBe("1/3個");
    expect(fmtAmount(0.25, "株")).toBe("1/4株");
    expect(fmtAmount(3, "個")).toBe("3個");
    expect(fmtAmount(null, "少々")).toBe("少々");
  });
  it("g・ml は分数にしない。計算の誤差（0.1+0.2）は丸める", () => {
    expect(fmtAmount(0.5, "g")).toBe("0.5g");
    expect(fmtAmount(150.04, "ml")).toBe("150ml");
    expect(fmtNumber(0.1 + 0.2, "本")).toBe("0.3");
  });
});

describe("食材カタログの検索", () => {
  it("ひらがな・別名でも見つかる", () => {
    expect(searchCatalog("こまつな").map((f) => f.name)).toContain("小松菜");
    expect(searchCatalog("シーチキン").map((f) => f.name)).toContain("ツナ缶");
    expect(searchCatalog("たまご").map((f) => f.name)).toContain("卵");
  });
  it("空の検索ではカテゴリの物がそろって出る", () => {
    const all = searchCatalog("");
    expect(all.length).toBe(FOOD_TABLE.length);
    const veg = searchCatalog("", "野菜");
    expect(veg.length).toBeGreaterThan(5);
    expect(veg.every((f) => f.category === "野菜")).toBe(true);
  });
});

describe("作り置き（作った料理の残り）", () => {
  const dish = leftoverDish("肉じゃが", 2, TODAY);
  it("2日の目安で、作り置きとして入る", () => {
    expect(dish.name).toBe("肉じゃが（作り置き）");
    expect(dish.unit).toBe("食分");
    expect(dish.amount).toBe(2);
    expect(isLeftoverDish(dish)).toBe(true);
    expect(prioritize([dish], TODAY)[0].daysLeft).toBe(2);
    expect(isLeftoverDish(createItem({ name: "じゃがいも", amount: 3, unit: "個", purchasedOn: TODAY }))).toBe(false);
  });
  it("レシピの材料として在庫から引かれない", () => {
    const items = [dish, stock("じゃがいも", 3, "個", 5)];
    expect(findStock(items, "じゃがいも").map((x) => x.name)).toEqual(["じゃがいも"]);
    const recipe: Recipe = { id: "r", name: "じゃがバター", minutes: 10, ingredients: [{ name: "じゃがいも", amount: 1, unit: "個" }], steps: ["焼く"], why: "" };
    const drafts = draftUsages(recipe, items, TODAY);
    expect(drafts.every((d) => d.candidates.every((c) => !isLeftoverDish(c)))).toBe(true);
  });
  it("見本の献立の材料にならず、「献立に入っていません」にも出ない", () => {
    const d = withItems([leftoverDish("鮭のムニエル", 1, TODAY), stock("キャベツ", 1, "玉", 5)]);
    const plan = buildTrialPlan(d, TODAY, { days: 2, perDay: 1, allowShopping: true });
    expect(allRecipes(plan).every((r) => r.ingredients.every((i) => !/作り置き/.test(i.name)))).toBe(true);
    expect(unusedUrgent(plan, d.items, TODAY)).toEqual([]);
  });
  it("Claudeへの文に「作り置きがあります」と書く（必ず使う には入れない）", () => {
    const d = withItems([leftoverDish("カレーライス", 2, TODAY)]);
    const text = buildRecipePrompt(d, TODAY, { days: 3, perDay: 1, allowShopping: true, extra: "" });
    expect(text).toMatch(/【作り置きがあります】カレーライス（作り置き）/);
    expect(text).not.toMatch(/【必ず使う：期限が近い】[^\n]*作り置き/);
  });
});

// ------------------------------------------------------------
// 2回目の見直し：何人分・バックアップの声かけ
// ------------------------------------------------------------
import { backupDue, scaleAmount, scaleRecipe, servingsLabel, servingsOf, SERVINGS_VISIBLE, tagPlanServings } from "@/lib/servings";
import { applyCook } from "@/lib/cook";

describe("何人分で作るか", () => {
  it("設定がない・おかしい値は1人分", () => {
    expect(servingsOf({})).toBe(1);
    expect(servingsOf({ servings: 0 })).toBe(1);
    expect(servingsOf({ servings: 9 })).toBe(6);
    expect(servingsOf({ servings: 2 })).toBe(2);
  });
  it("量のかけ算：g は整数、個・本は 1/4 きざみ、1/3 は 2/3 に、量なしはそのまま", () => {
    expect(scaleAmount(150, "g", 2)).toBe(300);
    expect(scaleAmount(0.5, "本", 3)).toBe(1.5);
    expect(scaleAmount(1 / 3, "個", 2)).toBeCloseTo(0.67, 2);
    expect(fmtAmount(scaleAmount(1 / 3, "個", 2), "個")).toBe("2/3個");
    expect(scaleAmount(null, "少々", 2)).toBeNull();
    expect(scaleAmount(1, "大さじ", 2)).toBe(2);
  });
  it("レシピを2人分に。もう2人分の物は2倍にしない。2人分→1人分にも戻せる", () => {
    const r = SAMPLE_RECIPES[0];
    const two = scaleRecipe(r, 2);
    expect(two.servings).toBe(2);
    r.ingredients.forEach((ing, i) => {
      if (ing.amount !== null) expect(two.ingredients[i].amount).toBeGreaterThan(ing.amount);
    });
    expect(scaleRecipe(two, 2)).toBe(two);
    const back = scaleRecipe(two, 1);
    expect(back.ingredients.map((i) => i.amount)).toEqual(r.ingredients.map((i) => i.amount));
    expect(servingsLabel(two)).toBe("👥 2人分");
    expect(servingsLabel(r)).toBeNull();
  });
  it("人数の設定は隠しているので、前に2人分にしていても、お試しの献立は1人分", () => {
    const one = withItems([stock("小松菜", 2, "束", 1), stock("卵", 10, "個", 10)]);
    const two = { ...one, settings: { ...one.settings, servings: 2 } };
    expect(SERVINGS_VISIBLE).toBe(false);
    const p1 = buildTrialPlan(one, TODAY, { days: 1, perDay: 1, allowShopping: false });
    const hidden = buildTrialPlan(two, TODAY, { days: 1, perDay: 1, allowShopping: false });
    expect(allRecipes(hidden)[0].ingredients).toEqual(allRecipes(p1)[0].ingredients);
  });
  it("（人数の設定を戻したとき用）2人分の材料だと、作ると2人分引かれる", () => {
    const one = withItems([stock("小松菜", 2, "束", 1), stock("卵", 10, "個", 10)]);
    const two = { ...one, settings: { ...one.settings, servings: 2 } };
    const p1 = buildTrialPlan(one, TODAY, { days: 1, perDay: 1, allowShopping: false });
    const p2 = buildTrialPlan(one, TODAY, { days: 1, perDay: 1, allowShopping: false }, trialCandidates([], 2));
    const r1 = allRecipes(p1)[0];
    const r2 = allRecipes(p2)[0];
    expect(r2.name).toBe(r1.name);
    expect(r2.servings).toBe(2);
    const k1 = r1.ingredients.find((i) => i.name === "小松菜")!;
    const k2 = r2.ingredients.find((i) => i.name === "小松菜")!;
    expect(k2.amount).toBeCloseTo(k1.amount! * 2, 5);
    const usages = r2.ingredients
      .filter((i) => i.amount !== null && i.name === "小松菜")
      .map((i) => ({ itemId: two.items[0].id, amount: i.amount! }));
    const after = applyCook({ ...emptyData(), ...two }, r2, usages, TODAY).data.items.find((x) => x.name === "小松菜");
    expect(after?.amount ?? 0).toBeCloseTo(2 - k2.amount!, 5);
  });
  it("Claudeへの文に人数が入り、返ってきた献立に人数の印が付く", () => {
    const d = withItems([stock("卵", 6, "個", 5)]);
    expect(buildRecipePrompt(d, TODAY, { days: 1, perDay: 1, allowShopping: true, extra: "" })).toMatch(/量は1人分です/);
    // 人数の設定は隠しているので、3人分の設定が残っていても1人分で頼みます
    const d3 = { ...d, settings: { ...d.settings, servings: 3 } };
    expect(buildRecipePrompt(d3, TODAY, { days: 1, perDay: 1, allowShopping: true, extra: "" })).toMatch(/量は1人分です/);
    const plan = buildTrialPlan(d, TODAY, { days: 1, perDay: 1, allowShopping: true });
    const tagged = tagPlanServings(plan, 3);
    expect(allRecipes(tagged).every((r) => r.servings === 3)).toBe(true);
    expect(tagPlanServings(plan, 1)).toBe(plan);
  });
  it("保存データの読み込みで人数・バックアップ日を守る（おかしい値は捨てる）", () => {
    const ok = sanitizeData({ settings: { dislikes: [], allergies: [], servings: 2, lastBackup: "2026-12-01" }, saved: [{ name: "a", ingredients: [], steps: [], servings: 2 }] });
    expect(ok.settings.servings).toBe(2);
    expect(ok.settings.lastBackup).toBe("2026-12-01");
    expect(ok.saved[0].servings).toBe(2);
    const bad = sanitizeData({ settings: { servings: "たくさん", lastBackup: "きのう" } });
    expect(bad.settings.servings).toBeUndefined();
    expect(bad.settings.lastBackup).toBeUndefined();
  });
});

describe("バックアップの声かけ", () => {
  it("食材が少ないうちは言わない", () => {
    expect(backupDue({}, 3, TODAY).due).toBe(false);
  });
  it("一度もしていない／30日以上前なら言う。最近したなら言わない", () => {
    expect(backupDue({}, 8, TODAY)).toEqual({ due: true, days: null });
    expect(backupDue({ lastBackup: "2026-11-01" }, 8, TODAY)).toEqual({ due: true, days: 44 });
    expect(backupDue({ lastBackup: "2026-12-10" }, 8, TODAY)).toEqual({ due: false, days: 5 });
  });
});

// ------------------------------------------------------------
// 3回目の見直し：ダークモード
// ------------------------------------------------------------
import { readFileSync } from "node:fs";

describe("ダークモードの色", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const block = (start: number) => css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const light = block(css.indexOf(":root {"));
  const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
  const dark = block(css.indexOf(":root {", darkStart));
  const names = (s: string) => [...s.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
  it("明るい色の名前はすべて、暗い色でも決めてある（色の付け忘れがない）", () => {
    const notColor = ["--radius", "--safe-bottom"];
    const missing = names(light).filter((n) => !notColor.includes(n) && !names(dark).includes(n));
    expect(missing).toEqual([]);
  });
  it("画面の部品に、白（#fff）の背景を直接書いていない（ダークで白く光らないように）", () => {
    const rest = css.slice(css.indexOf("}", darkStart));
    expect(rest).not.toMatch(/background:\s*#fff\b/i);
  });
});

// ------------------------------------------------------------
// 4回目の見直し：見本レシピを増やした（約110品）。データの質を確かめる
// ------------------------------------------------------------
describe("見本レシピのデータの質", () => {
  const unitOf = (name: string) => FOOD_TABLE.find((f) => f.name === name)?.unit;
  it("100品以上あり、名前と id が重ならない", () => {
    expect(SAMPLE_RECIPES.length).toBeGreaterThanOrEqual(100);
    expect(new Set(SAMPLE_RECIPES.map((r) => r.name)).size).toBe(SAMPLE_RECIPES.length);
    expect(new Set(SAMPLE_RECIPES.map((r) => r.id)).size).toBe(SAMPLE_RECIPES.length);
  });
  it("どのレシピも種類・時間・2〜5の手順がある", () => {
    for (const r of SAMPLE_RECIPES) {
      expect(r.kind, r.name).toBeDefined();
      expect(r.minutes, r.name).toBeGreaterThan(0);
      expect(r.steps.length, r.name).toBeGreaterThanOrEqual(2);
      expect(r.steps.length, r.name).toBeLessThanOrEqual(5);
    }
  });
  it("量のある材料は、食材表と同じ単位（在庫から引くときに換算がいらない）", () => {
    const bad: string[] = [];
    for (const r of SAMPLE_RECIPES)
      for (const i of r.ingredients) {
        const u = unitOf(i.name);
        if (i.amount !== null && u && u !== i.unit) bad.push(`${r.name}：${i.name} ${i.unit}（表は${u}）`);
      }
    expect(bad).toEqual([]);
  });
  it("食材表のほとんどの食材に、2品以上のレシピがある（同じレシピばかりにならない）", () => {
    const few = FOOD_TABLE.filter((f) => SAMPLE_RECIPES.filter((r) => recipeUses(r, f.name)).length < 2).map((f) => f.name);
    expect(few.filter((n) => !["刺身", "生姜", "にんにく"].includes(n))).toEqual([]);
  });
});

describe("お試しの献立の作り直し", () => {
  it("作り直すと、前と違うレシピが入る（早めに使う食材はやはり使う）", () => {
    const d = withItems([stock("小松菜", 1, "束", 1), stock("キャベツ", 1, "玉", 5), stock("卵", 10, "個", 10), stock("豚こま肉", 300, "g", 2), stock("玉ねぎ", 3, "個", 10)]);
    const opts = { days: 3, perDay: 1, allowShopping: false };
    const first = buildTrialPlan(d, TODAY, opts);
    const again = buildTrialPlan(d, TODAY, opts);
    expect(allRecipes(again).map((r) => r.name)).toEqual(allRecipes(first).map((r) => r.name)); // 同じ条件なら同じ
    const firstIds = allRecipes(first).map((r) => baseId(r.id));
    const remade = buildTrialPlan(d, TODAY, { ...opts, avoid: firstIds });
    const remadeIds = allRecipes(remade).map((r) => baseId(r.id));
    expect(remadeIds.some((id) => !firstIds.includes(id))).toBe(true);
    expect(allRecipes(remade).some((r) => r.ingredients.some((i) => i.name === "小松菜"))).toBe(true);
  });
});

// ------------------------------------------------------------
// 5回目の見直し：使い切った金額の目安・献立を送る
// ------------------------------------------------------------
import { estimateValue, monthMoney } from "@/lib/money";
import { planText } from "@/lib/share";
import { applyTidy } from "@/lib/cook";

describe("使い切った金額の目安", () => {
  it("食材表の全部の食材に値段がある", () => {
    expect(FOOD_TABLE.filter((f) => !f.price).map((f) => f.name)).toEqual([]);
  });
  it("よく買う量の値段。量があれば、その割合（最大3倍）", () => {
    expect(estimateValue("豚こま肉")).toBe(300);
    expect(estimateValue("豚こま肉", 100, "g")).toBe(150);
    expect(estimateValue("キャベツ", 0.5, "玉")).toBe(130); // 125 → 10円単位
    expect(estimateValue("卵", 100, "個")).toBe(840); // 3倍まで
    expect(estimateValue("ナゾの食材")).toBe(0);
    expect(estimateValue("肉じゃが（作り置き）", 2, "食分")).toBe(0);
  });
  it("今月の分だけ合計する。古い記録（金額なし）は、よく買う量の値段で数える", () => {
    let log = logFood([], "豚こま肉", "used", TODAY, 300);
    log = logFood(log, "キャベツ", "wasted", TODAY, 130);
    log = logFood(log, "牛乳", "used", "2026-11-30", 230);
    log = [...log, { id: "old", date: TODAY, name: "卵", kind: "used" as const }];
    expect(monthMoney(log, TODAY)).toEqual({ saved: 300 + 280, wasted: 130 });
  });
  it("「捨てた」には、残っていた量の分の金額が付く", () => {
    const cab = stock("キャベツ", 0.5, "玉", 3);
    const r = applyTidy({ items: [cab], foodLog: [] }, [{ itemId: cab.id, amount: 0.5, memo: "", status: "wasted" }], TODAY);
    expect(r.foodLog[0]).toMatchObject({ name: "キャベツ", kind: "wasted", value: 130 });
  });
  it("保存データの金額を守り、おかしい値は捨てる", () => {
    const d = sanitizeData({ foodLog: [{ date: TODAY, name: "卵", kind: "used", value: 280 }, { date: TODAY, name: "卵", kind: "used", value: "たくさん" }] });
    expect(d.foodLog[0].value).toBe(280);
    expect(d.foodLog[1].value).toBeUndefined();
  });
});

describe("献立を送る文", () => {
  it("日ごとの料理名・作った印・買い足す物が入る", () => {
    const d = withItems([stock("小松菜", 1, "束", 1), stock("卵", 6, "個", 10)]);
    const plan = buildTrialPlan(d, TODAY, { days: 2, perDay: 1, allowShopping: true });
    const first = allRecipes(plan)[0];
    const text = planText({ ...plan, doneRecipeIds: [first.id] });
    expect(text).toMatch(/^🍚 献立/);
    expect(text).toContain(`1日目（12/15`);
    expect(text).toContain(`${first.name}✓`);
    if (plan.shopping.length) expect(text).toContain("🛒 買い足す物");
  });
});

// ------------------------------------------------------------
// 6回目の見直し：見本の冷蔵庫で試す
// ------------------------------------------------------------
import { demoData, endDemo, hasDemoItems } from "@/lib/demo";

describe("見本の冷蔵庫", () => {
  const base = { ...emptyData(), settings: { dislikes: ["セロリ"], allergies: [] }, history: [{ id: "h", date: "2026-12-01", recipeName: "親子丼", ingredients: [] }] };
  const demo = demoData(TODAY, base);
  it("期限が近い食材を含む見本が入り、設定・記録は引きつぐ", () => {
    expect(hasDemoItems(demo)).toBe(true);
    expect(demo.items.length).toBeGreaterThanOrEqual(8);
    expect(demo.settings.dislikes).toEqual(["セロリ"]);
    const urgent = prioritize(demo.items, TODAY).filter((p) => p.daysLeft <= 2).map((p) => p.item.name);
    expect(urgent).toEqual(expect.arrayContaining(["小松菜", "鶏もも肉", "もやし"]));
  });
  it("見本でお試しの献立を作ると、期限の近い食材を使う（アプリの良さがすぐ分かる）", () => {
    // 献立の画面の最初の設定（3日・1日1品・買い物してもいい）と、買い物なしの両方で確かめます
    for (const allowShopping of [true, false]) {
      const plan = buildTrialPlan(demo, TODAY, { days: 3, perDay: 1, allowShopping });
      const used = allRecipes(plan).flatMap((r) => r.ingredients.map((i) => i.name));
      expect(used).toEqual(expect.arrayContaining(["小松菜", "鶏もも肉", "もやし"]));
      expect(unusedUrgent(plan, demo.items, TODAY)).toEqual([]); // 「入っていません」の注意が出ない
    }
  });
  it("終えると元に戻る。見本の間に自分で入れた食材は残し、見本・作り置きは消す", () => {
    const mine = createItem({ name: "トマト", amount: 2, unit: "個", purchasedOn: TODAY });
    const during = { ...demo, items: [...demo.items, mine, leftoverDish("肉じゃが", 1, TODAY)], history: [...demo.history, { id: "x", date: TODAY, recipeName: "見本で作った", ingredients: [] }] };
    const after = endDemo(during, base);
    expect(after.items.map((x) => x.name)).toEqual(["トマト"]);
    expect(after.history.map((m) => m.recipeName)).toEqual(["親子丼"]);
    expect(hasDemoItems(after)).toBe(false);
    expect(endDemo(during, null).items.map((x) => x.name)).toEqual(["トマト"]);
  });
});

// ------------------------------------------------------------
// 7回目の見直し：読みやすさ（文字と背景のコントラスト）
// ------------------------------------------------------------
describe("文字の読みやすさ（コントラスト 4.5 以上）", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const blockAt = (start: number) => css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const vars = (block: string) => Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const light = vars(blockAt(css.indexOf(":root {")));
  const dark = { ...light, ...vars(blockAt(css.indexOf(":root {", css.indexOf("@media (prefers-color-scheme: dark)")))) };
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const backs = ["--bg", "--card", "--pink", "--peach", "--lemon", "--mint", "--sky", "--lavender", "--soft"];
  for (const [mode, v] of [["明るい表示", light], ["ダーク", dark]] as const) {
    it(`${mode}：ふつうの文字・補足の文字が、どの背景でも読める`, () => {
      const bad: string[] = [];
      for (const fg of ["--text", "--muted"])
        for (const bg of backs) if (ratio(v[fg], v[bg]) < 4.5) bad.push(`${fg} on ${bg}: ${ratio(v[fg], v[bg]).toFixed(2)}`);
      expect(bad).toEqual([]);
    });
  }
});

// ------------------------------------------------------------
// ご指摘の不具合：「あと1日」の小松菜のレシピを「献立に入れる」と、4日目に入ってしまった
// ------------------------------------------------------------
import { addRecipeToPlan, dayLabel, lateIngredients, markCooked, moveRecipe, planDayDate, recipeDate } from "@/lib/planSchedule";
import { addDays } from "@/lib/dates";

describe("献立の日付と食材の期限", () => {
  // 3日分の献立がすでにある（小松菜は使っていない）ところに、あと1日の小松菜がある
  const komatsuna = stock("小松菜", 1, "束", 1);
  const items = [komatsuna, stock("卵", 10, "個", 10), stock("玉ねぎ", 3, "個", 10), stock("じゃがいも", 3, "個", 10)];
  const r = (id: string, name: string, ing: [string, number, string][]): Recipe => ({ id, name, minutes: 10, why: "", steps: ["作る"], ingredients: ing.map(([n, a, u]) => ({ name: n, amount: a, unit: u })) });
  const plan = {
    createdOn: TODAY, source: "trial" as const, shopping: [], comment: "", doneRecipeIds: [],
    days: [
      { day: 1, recipes: [r("a-d1", "卵焼き", [["卵", 2, "個"]])] },
      { day: 2, recipes: [r("b-d2", "肉じゃが", [["じゃがいも", 2, "個"]])] },
      { day: 3, recipes: [r("c-d3", "オニオンスープ", [["玉ねぎ", 1, "個"]])] },
    ],
  };
  const ohitashi = r("ohitashi", "小松菜のおひたし", [["小松菜", 0.5, "束"], ["しょうゆ", null as unknown as number, "適量"]]);

  it("【再現】あと1日の小松菜のレシピを献立に入れると、4日目ではなく今日に入る", () => {
    const res = addRecipeToPlan(plan, ohitashi, items, TODAY);
    expect(res.date).toBe(TODAY);
    const day1 = res.plan.days.find((d) => d.day === 1)!;
    expect(day1.recipes.map((x) => x.name)).toContain("小松菜のおひたし");
    expect(res.plan.days.some((d) => d.day === 4)).toBe(false);
    expect(lateIngredients(res.plan, items, TODAY).size).toBe(0);
    expect(unusedUrgent(res.plan, items, TODAY)).toEqual([]);
  });
  it("入れた小松菜のレシピが「次に作るごはん」になる（同じ日なら期限が近い物から）", () => {
    const res = addRecipeToPlan(plan, ohitashi, items, TODAY);
    expect(nextRecipe(res.plan, items, TODAY)!.name).toBe("小松菜のおひたし");
    // 数日前の献立（過ぎた日に卵焼きが残っている）でも、期限の近いほうが先
    const old = { ...res.plan, createdOn: addDays(TODAY, -3) };
    const res2 = addRecipeToPlan({ ...plan, createdOn: addDays(TODAY, -3) }, ohitashi, items, TODAY);
    expect(res2.date).toBe(TODAY);
    expect(nextRecipe(res2.plan, items, TODAY)!.name).toBe("小松菜のおひたし");
    expect(nextRecipe(old)!.name).toBe("卵焼き"); // 在庫を渡さないときは、今までどおり並び順
  });
  it("急がない食材だけのレシピは、今までどおり最後の日の次に入る", () => {
    const res = addRecipeToPlan(plan, r("tamago", "ゆで卵", [["卵", 1, "個"]]), items, TODAY);
    expect(res.date).toBe(addDays(TODAY, 3));
    expect(res.plan.days.map((d) => d.day)).toEqual([1, 2, 3, 4]);
  });
  it("同じレシピを同じ日に2回入れても、id が重ならない", () => {
    const a = addRecipeToPlan(plan, ohitashi, items, TODAY).plan;
    const b = addRecipeToPlan(a, ohitashi, items, TODAY).plan;
    const ids = allRecipes(b).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => baseId(id) === "ohitashi").length).toBe(2);
  });
  it("期限より後の日に入っていると「間に合わない」と分かり、「早めに使う」の注意にも出る", () => {
    const latePlan = { ...plan, days: [...plan.days, { day: 4, recipes: [{ ...ohitashi, id: "ohitashi-d4" }] }] };
    const late = lateIngredients(latePlan, items, TODAY);
    expect(late.get("ohitashi-d4")).toEqual([{ name: "小松菜", expiry: addDays(TODAY, 1) }]);
    expect(unusedUrgent(latePlan, items, TODAY)).toEqual(["小松菜"]);
    // 「今日に移す」と解決する
    const moved = moveRecipe(latePlan, "ohitashi-d4", TODAY);
    expect(moved.days.map((d) => d.day)).toEqual([1, 2, 3]);
    expect(recipeDate(moved, "ohitashi-d4", TODAY)).toBe(TODAY);
    expect(lateIngredients(moved, items, TODAY).size).toBe(0);
    expect(unusedUrgent(moved, items, TODAY)).toEqual([]);
  });
  it("同じ食材が2つあり、新しい方が間に合うなら「間に合わない」とは言わない", () => {
    const two = [...items, stock("小松菜", 1, "束", 5)];
    const latePlan = { ...plan, days: [...plan.days, { day: 4, recipes: [{ ...ohitashi, id: "ohitashi-d4" }] }] };
    expect(lateIngredients(latePlan, two, TODAY).size).toBe(0);
  });
  it("数日前に作った献立：過ぎた日のまだ作っていない料理は「今日」として扱い、見出しも正しい", () => {
    const old = { ...plan, createdOn: addDays(TODAY, -2) };
    expect(dayLabel(planDayDate(old, 1), TODAY)).toBe("過ぎた日");
    expect(dayLabel(planDayDate(old, 3), TODAY)).toBe("今日");
    expect(dayLabel(planDayDate(plan, 2), TODAY)).toBe("明日");
    expect(recipeDate(old, "a-d1", TODAY)).toBe(TODAY);
    // 古い献立に足すときも、今日（＝3日目）に入る
    const res = addRecipeToPlan(old, ohitashi, items, TODAY);
    expect(res.date).toBe(TODAY);
    expect(res.plan.days.find((d) => d.day === 3)!.recipes.map((x) => x.name)).toContain("小松菜のおひたし");
  });
  it("レシピ画面から「作った」を押しても、献立の同じ料理に「作った」の印が付く", () => {
    const withIt = addRecipeToPlan(plan, ohitashi, items, TODAY).plan;
    const marked = markCooked(withIt, ohitashi); // レシピ画面の id は "ohitashi"
    const id = allRecipes(withIt).find((x) => x.name === "小松菜のおひたし")!.id;
    expect(marked.doneRecipeIds).toEqual([id]);
    expect(markCooked(marked, ohitashi)).toBe(marked); // 2回目は何もしない…
    // …ではなく、2品目があればそちらに付く
    const twice = addRecipeToPlan(withIt, ohitashi, items, TODAY).plan;
    const m2 = markCooked(markCooked(twice, ohitashi), ohitashi);
    expect(m2.doneRecipeIds.length).toBe(2);
    // 献立にない料理なら献立は変わらない
    expect(markCooked(plan, r("x", "ないレシピ", []))).toBe(plan);
  });
  it("applyCook（作った）でも、レシピ画面から作った料理が献立で「作った」になる", () => {
    const withIt = addRecipeToPlan(plan, ohitashi, items, TODAY).plan;
    const d = { ...withItems(items), plan: withIt };
    const out = applyCook(d, ohitashi, [{ itemId: komatsuna.id, amount: 0.5 }], TODAY).data;
    expect(out.plan!.doneRecipeIds.length).toBe(1);
    expect(nextRecipe(out.plan!)!.name).toBe("卵焼き");
  });
});

describe("いろいろな冷蔵庫で、お試し献立が期限を守る", () => {
  // 決まった順に出る「乱数」で、食材の組み合わせ・期限・日数・品数を変えた冷蔵庫を150通り作ります
  it("期限より後の日に、その食材を使うレシピを入れない（150通り）", { timeout: 120000 }, () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let checked = 0;
    for (let n = 0; n < 150; n++) {
      const items = Array.from({ length: 3 + Math.floor(rnd() * 8) }, () => {
        const f = FOOD_TABLE[Math.floor(rnd() * FOOD_TABLE.length)];
        return stock(f.name, f.amount, f.unit, Math.floor(rnd() * 7));
      });
      const opts = { days: 1 + Math.floor(rnd() * 5), perDay: 1 + Math.floor(rnd() * 2), allowShopping: rnd() < 0.5 };
      const plan = buildTrialPlan(withItems(items), TODAY, opts);
      const late = lateIngredients(plan, items, TODAY);
      expect([...late.entries()], JSON.stringify({ items: items.map((i) => [i.name, i.baseDays]), opts })).toEqual([]);
      // 今日が期限の食材は、使うなら1日目
      for (const d of plan.days) {
        for (const r of d.recipes) {
          // （同じ食材で期限の遅い物もあるときは、そちらを使えるので除きます）
          for (const i of items.filter((x) => x.baseDays === 0 && !items.some((y) => y.baseDays > 0 && sameIngredient(y.name, x.name)))) {
            if (d.day > 1 && r.ingredients.some((g) => sameIngredient(g.name, i.name)) && !plan.shopping.some((s) => sameIngredient(s.name, i.name))) {
              throw new Error(`${i.name}（今日まで）が${d.day}日目の${r.name}に入っています`);
            }
          }
        }
      }
      checked++;
    }
    expect(checked).toBe(150);
  });
  it("今日が期限の食材が3つあるとき、1日2品なら1日目に急ぐ物を2つ使い、同じ食材ばかり続けない", () => {
    const items = [stock("ブロッコリー", 1, "株", 0), stock("さつまいも", 2, "本", 0), stock("ひき肉", 200, "g", 0)];
    const plan = buildTrialPlan(withItems(items), TODAY, { days: 3, perDay: 2, allowShopping: true });
    const day1 = plan.days.find((d) => d.day === 1)!.recipes;
    const used = items.filter((i) => usesIn(day1, i.name)).map((i) => i.name);
    expect(used.length).toBeGreaterThanOrEqual(2);
    // 入れられなかった物があれば、その理由がコメントに書いてある
    const missed = unusedUrgent(plan, items, TODAY);
    for (const m of missed) expect(plan.comment).toContain(m);
  });
});

describe("お試しの献立：買い足し前提で、数日かけて使い切る（指示書 2-3）", () => {
  it("指示書の例：じゃがいも・玉ねぎ → 後の日に残りを使うレシピが入る", () => {
    const items = [stock("じゃがいも", 3, "個", 2), stock("玉ねぎ", 3, "個", 2)];
    const plan = buildTrialPlan(withItems(items), TODAY, { days: 3, perDay: 1, allowShopping: true });
    expect(plan.days.length).toBe(3);
    // 1日目にじゃがいも・玉ねぎを使い、2日目以降のどこかで「残り」を使う
    expect(usesIn(plan.days[0].recipes, "じゃがいも") || usesIn(plan.days[0].recipes, "玉ねぎ")).toBe(true);
    expect(plan.days.slice(1).some((d) => d.recipes.some((r) => /残り/.test(r.why)))).toBe(true);
  });
  it("買い足しは大きく減点しない：材料を1つ買えば作れるレシピも選ばれる", () => {
    const items = [stock("小松菜", 1, "束", 1)];
    const plan = buildTrialPlan(withItems(items), TODAY, { days: 3, perDay: 1, allowShopping: true });
    expect(plan.days.length).toBe(3);
    expect(plan.shopping.length).toBeGreaterThan(0);
  });
  it("買い足した物の残りは、後の日のレシピで使う（例：玉ねぎ3個入りを1個だけ使う）", () => {
    let found = false;
    // 冷蔵庫が少ないときほど、買い足した物の残りをつなげて使います
    for (const first of ["豚こま肉", "鶏もも肉", "卵", "キャベツ"]) {
      const plan = buildTrialPlan(withItems([stock(first, FOOD_TABLE.find((f) => f.name === first)!.amount, FOOD_TABLE.find((f) => f.name === first)!.unit, 1)]), TODAY, {
        days: 4,
        perDay: 1,
        allowShopping: true,
      });
      if (allRecipes(plan).some((r) => /買い足した/.test(r.why))) found = true;
    }
    expect(found).toBe(true);
  });
});
