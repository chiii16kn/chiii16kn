// 使う流れの「段階（しおり）」のテストです。途中で閉じても、続きから戻れるかを確かめます。
import { describe, expect, it } from "vitest";
import { cookHref, endFlow, findPlanRecipe, resumeOf, STEPS, stepTarget, withFlow } from "@/lib/flow";
import { emptyData, sanitizeData } from "@/lib/storage";
import { createItem } from "@/lib/inventory";
import type { AppData, Plan, Recipe } from "@/lib/types";

const TODAY = "2026-12-15";
const recipe: Recipe = { id: "nikujaga-d1", name: "肉じゃが", minutes: 20, why: "", steps: ["煮る"], ingredients: [{ name: "じゃがいも", amount: 2, unit: "個" }] };
const plan: Plan = { createdOn: TODAY, source: "claude", days: [{ day: 1, recipes: [recipe] }], shopping: [], comment: "", doneRecipeIds: [] };
const base = (): AppData => ({ ...emptyData(), plan });

describe("使う流れの段階（しおり）", () => {
  it("段階は5つ：冷蔵庫 → 決める → 買い物 → 作る → 整理", () => {
    expect(STEPS.map((s) => s.label)).toEqual(["冷蔵庫", "決める", "買い物", "作る", "整理"]);
  });
  it("作る途中で閉じたら、ホームに「続きから：○○を作る」", () => {
    const d = withFlow(base(), "cook", TODAY, recipe);
    expect(resumeOf(d, TODAY)).toEqual({ step: "cook", href: cookHref(recipe.id), label: "「肉じゃが」を作る" });
  });
  it("もう作ったレシピ・献立から消えたレシピの続きは出さない", () => {
    const d = withFlow(base(), "cook", TODAY, recipe);
    expect(resumeOf({ ...d, plan: { ...plan, doneRecipeIds: [recipe.id] } }, TODAY)).toBeNull();
    expect(resumeOf({ ...d, plan: null }, TODAY)).toBeNull();
  });
  it("買い物の途中：買う物が残っていれば「材料を買う」、無ければ出さない", () => {
    const d = withFlow({ ...base(), shopping: [{ id: "s", name: "鮭", amount: 1, unit: "切れ", forRecipe: "肉じゃが", checked: false }] }, "shop", TODAY, recipe);
    expect(resumeOf(d, TODAY)?.label).toBe("「肉じゃが」の材料を買う");
    expect(resumeOf({ ...d, shopping: [] }, TODAY)).toBeNull();
  });
  it("整理の途中：整理する食材がまだ冷蔵庫にあれば、整理の画面へ戻る", () => {
    const item = createItem({ name: "玉ねぎ", amount: 2, unit: "個", purchasedOn: TODAY });
    const d = withFlow({ ...base(), items: [item] }, "tidy", TODAY, recipe, [item.id]);
    expect(resumeOf(d, TODAY)).toEqual({ step: "tidy", href: cookHref(recipe.id, "tidy"), label: "「肉じゃが」の余りを整理する" });
    expect(resumeOf({ ...d, items: [] }, TODAY)).toBeNull();
  });
  it("3日以上前のしおりは出さない・終えたら外れる", () => {
    const d = withFlow(base(), "cook", "2026-12-12", recipe);
    expect(resumeOf(d, TODAY)).toBeNull();
    expect(endFlow(withFlow(base(), "cook", TODAY, recipe)).flow).toBeNull();
  });
  it("「冷蔵庫」「決める」は、ホームのボタンから始められるので続きは出さない", () => {
    expect(resumeOf(withFlow(base(), "decide", TODAY), TODAY)).toBeNull();
    expect(resumeOf(withFlow(base(), "add", TODAY), TODAY)).toBeNull();
  });
  it("保存データの読み込み：おかしいしおりは捨て、正しいしおりは残す（開き直しても続きから）", () => {
    expect(sanitizeData({ flow: { step: "eat", on: TODAY } }).flow).toBeNull();
    expect(sanitizeData({ flow: "cook" }).flow).toBeNull();
    const ok = sanitizeData({ flow: { step: "cook", recipeId: "nikujaga-d1", recipeName: "肉じゃが", itemIds: ["a", 3], on: TODAY } }).flow;
    expect(ok).toEqual({ step: "cook", recipeId: "nikujaga-d1", recipeName: "肉じゃが", itemIds: ["a"], on: TODAY });
    expect(sanitizeData({}).flow).toBeNull();
  });
  it("献立の中からレシピを探す", () => {
    expect(findPlanRecipe(plan, "nikujaga-d1")?.name).toBe("肉じゃが");
    expect(findPlanRecipe(plan, "x")).toBeNull();
    expect(findPlanRecipe(null, "nikujaga-d1")).toBeNull();
  });
});

describe("段階の帯の丸を押したときの行き先", () => {
  it("①冷蔵庫・②決める・③買い物は、いつでもその画面へ", () => {
    const d = emptyData();
    expect(stepTarget("add", d, TODAY).href).toBe("/add");
    expect(stepTarget("decide", d, TODAY).href).toBe("/suggest");
    expect(stepTarget("shop", d, TODAY).href).toBe("/shopping");
  });
  it("④作る：進めているレシピへ。しおりが無ければ献立の次のレシピへ", () => {
    expect(stepTarget("cook", withFlow(base(), "shop", TODAY, recipe), TODAY).href).toBe(cookHref(recipe.id));
    expect(stepTarget("cook", base(), TODAY).href).toBe(cookHref(recipe.id));
  });
  it("④作る：献立が無い・全部作った → 行かずに「決める」で献立を作るよう案内", () => {
    const none = stepTarget("cook", emptyData(), TODAY);
    expect(none.href).toBeNull();
    expect(none.why).toContain("決める");
    expect(stepTarget("cook", { ...base(), plan: { ...plan, doneRecipeIds: [recipe.id] } }, TODAY).href).toBeNull();
  });
  it("④作る：作り終えたレシピのしおりが残っていても、次のレシピへ（整理の途中なら、作ったレシピへ戻る）", () => {
    const r2: Recipe = { ...recipe, id: "curry-d2", name: "カレー" };
    const p2: Plan = { ...plan, days: [{ day: 1, recipes: [recipe] }, { day: 2, recipes: [r2] }], doneRecipeIds: [recipe.id] };
    expect(stepTarget("cook", withFlow({ ...base(), plan: p2 }, "cook", TODAY, recipe), TODAY).href).toBe(cookHref(r2.id));
    expect(stepTarget("cook", withFlow({ ...base(), plan: p2 }, "tidy", TODAY, recipe, ["a"]), TODAY).href).toBe(cookHref(recipe.id));
  });
  it("3日以上前のしおりは使わない（⑤整理には行かず、④は献立の次のレシピ）", () => {
    const old = withFlow(base(), "tidy", "2026-12-12", recipe, ["a"]);
    expect(stepTarget("tidy", old, TODAY).href).toBeNull();
  });
  it("⑤整理：「作った！」の後だけ整理の画面へ。それ以外は案内だけ", () => {
    expect(stepTarget("tidy", withFlow(base(), "tidy", TODAY, recipe, ["a"]), TODAY).href).toBe(cookHref(recipe.id, "tidy"));
    const no = stepTarget("tidy", withFlow(base(), "cook", TODAY, recipe), TODAY);
    expect(no.href).toBeNull();
    expect(no.why).toContain("作った");
  });
});
