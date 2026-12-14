// ============================================================
// 提案・Claudeの返答の読み取り・「作った」・レシートのテストです。
// ============================================================

import { describe, expect, it } from "vitest";
import { createItem } from "@/lib/inventory";
import { emptyData } from "@/lib/storage";
import { buildTrialPlan } from "@/lib/trialPlan";
import { allRecipes, amountToBuy, mergeShopping, missingForRecipe, nextRecipe, removeAvoided } from "@/lib/planUtils";
import { extractJson } from "@/lib/extractJson";
import { parseAmount, parsePlanResponse } from "@/lib/planParse";
import { parseMemoResponse } from "@/lib/memoParse";
import { applyCook, applyTidy, draftUsages } from "@/lib/cook";
import { buildRecipePrompt, buildMemoPrompt } from "@/lib/prompts";
import { buildReceiptPrompt, parseReceiptResponse, rowToItemInput } from "@/lib/receipt";
import { notRecentlyEaten, recentMeals } from "@/lib/history";
import type { AppData, Recipe } from "@/lib/types";

const TODAY = "2026-12-14";

function dataWith(items: AppData["items"], over: Partial<AppData> = {}): AppData {
  return { ...emptyData(), items, ...over };
}

const potatoOnion = () =>
  dataWith([
    createItem({ name: "玉ねぎ", amount: 2, unit: "個", purchasedOn: "2026-12-01" }), // 12/15 まで
    createItem({ name: "じゃがいも", amount: 2, unit: "個", purchasedOn: "2026-12-02" }), // 12/16 まで
  ]);

describe("お試しモードの献立", () => {
  it("じゃがいも・玉ねぎから、数日かけて使い切る流れになる", () => {
    const plan = buildTrialPlan(potatoOnion(), TODAY, { days: 3, perDay: 2, allowShopping: true });
    const names = plan.days.map((d) => d.recipes.map((r) => r.name));
    // 1日目は期限の近い玉ねぎ・じゃがいもを使う料理
    const day1 = plan.days[0].recipes.flatMap((r) => r.ingredients.map((i) => i.name));
    expect(day1).toEqual(expect.arrayContaining(["玉ねぎ", "じゃがいも"]));
    // 後の日に「残りの玉ねぎを使い切る」説明が付くレシピがある
    const later = plan.days.slice(1).flatMap((d) => d.recipes);
    expect(later.some((r) => r.why.includes("残り"))).toBe(true);
    expect(names.flat().length).toBeGreaterThanOrEqual(3);
    // 買い足しリストに、在庫にない食材が入る
    expect(plan.shopping.length).toBeGreaterThan(0);
    expect(plan.shopping.every((s) => s.forRecipe)).toBe(true);
  });

  it("買い足しなしなら、在庫だけで作れる物だけ", () => {
    const d = dataWith([createItem({ name: "もやし", amount: 200, unit: "g", purchasedOn: TODAY })]);
    const plan = buildTrialPlan(d, TODAY, { days: 3, perDay: 1, allowShopping: false });
    expect(allRecipes(plan).map((r) => r.name)).toEqual(["もやしのナムル"]);
    expect(plan.shopping).toEqual([]);
  });

  it("在庫だけで作れる物がなければ、その理由を返す", () => {
    const plan = buildTrialPlan(emptyData(), TODAY, { days: 2, perDay: 1, allowShopping: false });
    expect(plan.days).toEqual([]);
    expect(plan.comment).toMatch("買い物してもいい");
  });

  it("苦手・アレルギーの食材を含むレシピは出さない", () => {
    const d = { ...potatoOnion(), settings: { dislikes: ["玉ねぎ"], allergies: ["卵"] } };
    const plan = buildTrialPlan(d, TODAY, { days: 5, perDay: 2, allowShopping: true });
    const used = allRecipes(plan).flatMap((r) => r.ingredients.map((i) => i.name));
    expect(used).not.toContain("玉ねぎ");
    expect(used).not.toContain("卵");
  });
});

describe("献立の計算", () => {
  const recipe: Recipe = {
    id: "r",
    name: "テスト",
    minutes: 10,
    ingredients: [
      { name: "玉ねぎ", amount: 3, unit: "個" },
      { name: "豚肉", amount: 0.2, unit: "kg" },
      { name: "しょうゆ", amount: null, unit: "大さじ1" },
    ],
    steps: ["焼く"],
    why: "",
  };
  it("足りない食材と量（単位の換算、調味料は除く）", () => {
    const items = [
      createItem({ name: "タマネギ", amount: 2, unit: "個", purchasedOn: TODAY }),
      createItem({ name: "豚肉", amount: 150, unit: "g", purchasedOn: TODAY }),
    ];
    expect(missingForRecipe(recipe, items)).toEqual([
      { name: "玉ねぎ", amount: 1, unit: "個" },
      { name: "豚肉", amount: 0.05, unit: "kg" },
    ]);
  });
  it("苦手な食材を含むレシピを外し、何を外したかを返す", () => {
    const plan = { createdOn: TODAY, source: "claude" as const, days: [{ day: 1, recipes: [recipe] }], shopping: [], comment: "", doneRecipeIds: [] };
    const r = removeAvoided(plan, { dislikes: [], allergies: ["たまねぎ"] });
    expect(r.plan.days).toEqual([]);
    expect(r.removed[0]).toMatch("テスト");
  });
  it("買い物リストは同じ物をまとめる", () => {
    const a = { id: "1", name: "豚こま肉", amount: 100, unit: "g", forRecipe: "酢豚", checked: false };
    const b = { id: "2", name: "豚こま", amount: 50, unit: "g", forRecipe: "炒め物", checked: false };
    const out = mergeShopping([a], [b]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ amount: 150, forRecipe: "酢豚、炒め物" });
  });
  it("買う量は、よく買う量より少なくしない", () => {
    expect(amountToBuy("玉ねぎ", 0.5, "個")).toEqual({ amount: 3, unit: "個" });
    expect(amountToBuy("豚こま肉", 0.3, "kg")).toEqual({ amount: 300, unit: "g" });
    expect(amountToBuy("謎の食材", null, "")).toEqual({ amount: 1, unit: "個" });
  });
});

describe("Claudeの返答からJSONを取り出す", () => {
  it("前後に文章があっても取り出せる", () => {
    const r = extractJson('はい！献立です。\n```json\n{"days": []}\n```\nいかがでしょう？');
    expect(r).toEqual({ ok: true, value: { days: [] } });
  });
  it("コードブロックがなくても { } を探して取り出せる", () => {
    const r = extractJson('こちら {"a": {"b": "}"}} です');
    expect(r).toEqual({ ok: true, value: { a: { b: "}" } } });
  });
  it("最後の余計なカンマや飾りの引用符を直す", () => {
    expect(extractJson('{"a": [1, 2,],}')).toEqual({ ok: true, value: { a: [1, 2] } });
    expect(extractJson("{“a”: 1}")).toEqual({ ok: true, value: { a: 1 } });
  });
  it("空・JSOMなし・途中で切れている を見分けて、直し方を返す", () => {
    expect(extractJson("  ")).toMatchObject({ ok: false, reason: "empty" });
    expect(extractJson("すみません、分かりません")).toMatchObject({ ok: false, reason: "notfound" });
    const cut = extractJson('```json\n{"days": [{"day": 1, "recipes": [');
    expect(cut).toMatchObject({ ok: false, reason: "truncated" });
    if (!cut.ok) expect(cut.hint).toMatch("続き");
  });
});

describe("献立の返答の読み取り", () => {
  const reply = `承知しました。
\`\`\`json
{
  "days": [
    {"day": 1, "recipes": [
      {"name": "オニオンスープ", "minutes": "約15分", "ingredients": [
        {"name": "玉ねぎ", "amount": "1/2", "unit": "個"},
        {"name": "コンソメ", "amount": null, "unit": "小さじ1"},
        "じゃがいも 1と1/2個"
      ], "steps": "1. 切る 2. 煮る", "why": "玉ねぎの期限が近いため"},
      {"minutes": 5}
    ]},
    {"day": 2, "recipes": [{"name": "酢豚", "ingredients": [{"name": "豚こま肉", "amount": 150, "unit": "g"}], "steps": ["焼く"]}]}
  ],
  "shopping": [{"name": "豚こま肉", "amount": 150, "unit": "g", "for": "酢豚"}],
  "comment": "2日で使い切ります"
}
\`\`\``;

  it("多少違う書き方も受け入れて献立にする", () => {
    const r = parsePlanResponse(reply, TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [soup] = r.value.days[0].recipes;
    expect(soup.minutes).toBe(15);
    expect(soup.ingredients[0]).toEqual({ name: "玉ねぎ", amount: 0.5, unit: "個" });
    expect(soup.ingredients[1]).toEqual({ name: "コンソメ", amount: null, unit: "小さじ1" });
    expect(soup.ingredients[2]).toEqual({ name: "じゃがいも", amount: 1.5, unit: "個" });
    expect(soup.steps).toEqual(["切る", "煮る"]);
    expect(r.value.shopping[0]).toMatchObject({ name: "豚こま肉", amount: 150, forRecipe: "酢豚" });
    // 名前のないレシピは外して、そのことを知らせる
    expect(r.value.days[0].recipes).toHaveLength(1);
    expect(r.warnings.join()).toMatch("料理名がなかった");
  });
  it("献立でない返答には、分かる言葉のエラー", () => {
    const r = parsePlanResponse('{"items": []}', TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch("献立");
    expect(parsePlanResponse('{"days": [{"day":1,"recipes":[]}]}', TODAY).ok).toBe(false);
  });
  it("量の読み取り", () => {
    expect(parseAmount("200g")).toEqual({ amount: 200, unitFromText: "g" });
    expect(parseAmount("１／２")).toEqual({ amount: 0.5, unitFromText: "" });
    expect(parseAmount("少々")).toEqual({ amount: null, unitFromText: "少々" });
    expect(parseAmount(-1).amount).toBeNull();
  });
});

describe("依頼文", () => {
  it("在庫・期限・苦手な食材・形式の指定が入っている", () => {
    const d = { ...potatoOnion(), settings: { dislikes: ["セロリ"], allergies: ["えび"] } };
    const p = buildRecipePrompt(d, TODAY, { days: 3, perDay: 1, allowShopping: true, extra: "15分以内" });
    expect(p).toMatch("玉ねぎ 2個");
    expect(p).toMatch("期限の目安");
    expect(p).toMatch("絶対に使わない】えび");
    expect(p).toMatch("セロリ");
    expect(p).toMatch("15分以内");
    expect(p).toMatch("```json");
    // 玉ねぎ（期限が近い）が、じゃがいもより先に書かれている
    expect(p.indexOf("玉ねぎ 2個")).toBeLessThan(p.indexOf("じゃがいも 2個"));
  });
  it("メモの相談とレシートの依頼文", () => {
    const x = { ...createItem({ name: "卵", amount: 6, unit: "個", purchasedOn: TODAY }), memo: "常温に置いた" };
    expect(buildMemoPrompt([x], TODAY)).toMatch(x.id);
    expect(buildReceiptPrompt(TODAY)).toMatch("confidence");
  });
});

describe("メモの相談の返答", () => {
  it("知っている食材だけ反映し、変な日数は外す", () => {
    const a = { ...createItem({ name: "卵", amount: 6, unit: "個", purchasedOn: TODAY }), memo: "常温に置いた" };
    const b = { ...createItem({ name: "パン", amount: 1, unit: "袋", purchasedOn: TODAY }), memo: "袋を開けた" };
    const text = JSON.stringify({ items: [{ id: a.id, days: 2, from: "memo", reason: "常温のため短め" }, { id: b.id, days: "不明" }, { id: "zzz", days: 3 }] });
    const r = parseMemoResponse(text, [a, b]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value[a.id]).toEqual({ memo: "常温に置いた", days: 2, from: "memo", reason: "常温のため短め" });
    expect(r.value[b.id]).toBeUndefined();
    expect(r.warnings).toHaveLength(2);
  });
});

describe("作った → 在庫から引く → 余りの整理", () => {
  it("レシピの量を在庫の単位に換算した下書きを作る", () => {
    const meat = createItem({ name: "豚こま肉", amount: 300, unit: "g", purchasedOn: TODAY });
    const onion = createItem({ name: "玉ねぎ", amount: 2, unit: "個", purchasedOn: TODAY });
    const recipe: Recipe = {
      id: "r1", name: "炒め物", minutes: 10, steps: [], why: "",
      ingredients: [
        { name: "豚こま", amount: 0.1, unit: "kg" },
        { name: "玉ねぎ", amount: 100, unit: "g" }, // 個 と g は換算できない
        { name: "塩", amount: null, unit: "少々" },
        { name: "ピーマン", amount: 1, unit: "個" }, // 在庫なし
      ],
    };
    const drafts = draftUsages(recipe, [meat, onion], TODAY);
    expect(drafts).toHaveLength(3); // 塩は対象外
    expect(drafts[0]).toMatchObject({ itemId: meat.id, amount: 100 });
    expect(drafts[1]).toMatchObject({ itemId: onion.id, amount: null });
    expect(drafts[1].hint).toMatch("個");
    expect(drafts[2]).toMatchObject({ itemId: null });
  });

  it("在庫から引き、記録を残し、献立に作った印を付ける", () => {
    const d0 = potatoOnion();
    const plan = buildTrialPlan(d0, TODAY, { days: 2, perDay: 1, allowShopping: true });
    const d1 = { ...d0, plan };
    const first = nextRecipe(plan)!;
    const drafts = draftUsages(first, d1.items, TODAY);
    const { data: d2, touchedIds } = applyCook(d1, first, drafts, TODAY);
    expect(d2.plan!.doneRecipeIds).toEqual([first.id]);
    expect(nextRecipe(d2.plan!)!.id).not.toBe(first.id);
    expect(d2.history[0].recipeName).toBe(first.name);
    // 引いた分だけ在庫が減っている
    const before = d1.items.reduce((s, x) => s + x.amount, 0);
    const after = d2.items.reduce((s, x) => s + x.amount, 0);
    expect(after).toBeLessThan(before);
    expect(touchedIds.length).toBeGreaterThan(0);
  });

  it("作って量が0になった食材は、在庫から外して「使い切った」に記録する", () => {
    const egg = createItem({ name: "卵", amount: 2, unit: "個", purchasedOn: TODAY });
    const d0 = dataWith([egg]);
    const recipe: Recipe = { id: "t", name: "卵焼き", minutes: 5, ingredients: [{ name: "卵", amount: 2, unit: "個" }], steps: [], why: "" };
    const r = applyCook(d0, recipe, draftUsages(recipe, d0.items, TODAY), TODAY);
    expect(r.data.items).toEqual([]);
    expect(r.usedUp).toEqual(["卵"]);
    expect(r.touchedIds).toEqual([]);
    expect(r.data.foodLog.map((e) => e.kind)).toEqual(["used"]);
  });

  it("余りの整理で「捨てた」を選ぶと、捨てた記録が残る", () => {
    const a = createItem({ name: "もやし", amount: 100, unit: "g", purchasedOn: TODAY });
    const r = applyTidy({ items: [a], foodLog: [] }, [{ itemId: a.id, amount: 100, memo: "", status: "wasted" }], TODAY);
    expect(r.items).toEqual([]);
    expect(r.foodLog[0]).toMatchObject({ name: "もやし", kind: "wasted" });
  });

  it("余りの整理：量の修正・冷凍メモ・使い切りを反映する", () => {
    const a = createItem({ name: "玉ねぎ", amount: 1, unit: "個", purchasedOn: "2026-12-01" });
    const b = createItem({ name: "豚こま肉", amount: 50, unit: "g", purchasedOn: "2026-12-13" });
    const c = createItem({ name: "もやし", amount: 0, unit: "g", purchasedOn: "2026-12-13" });
    const { items: out, foodLog } = applyTidy(
      { items: [a, b, c], foodLog: [] },
      [
        { itemId: a.id, amount: 0.5, memo: "", status: "keep" },
        { itemId: b.id, amount: 50, memo: "冷凍した", status: "keep" },
        { itemId: c.id, amount: 0, memo: "", status: "keep" },
      ],
      TODAY,
    );
    expect(out.map((x) => x.name)).toEqual(["玉ねぎ", "豚こま肉"]); // 量0のもやしは外れる
    expect(out[0].amount).toBe(0.5);
    expect(foodLog.map((e) => `${e.name}:${e.kind}`)).toEqual(["もやし:used"]);
    expect(out[1]).toMatchObject({ memo: "冷凍した", memoOn: TODAY });
  });

  it("最近食べた物・食べていない食材", () => {
    const d = dataWith([], {
      history: [
        { id: "1", date: "2026-12-13", recipeName: "親子丼", ingredients: ["鶏もも肉", "卵"] },
        { id: "2", date: "2026-11-01", recipeName: "納豆ごはん", ingredients: ["納豆"] },
      ],
      buyStats: { 卵: { count: 3, amount: 10, unit: "個" }, 納豆: { count: 2, amount: 3, unit: "パック" } },
    });
    expect(recentMeals(d.history, TODAY).map((m) => m.recipeName)).toEqual(["親子丼"]);
    expect(notRecentlyEaten(d, TODAY)).toEqual(["納豆"]);
  });
});

describe("レシートの返答", () => {
  const reply = `読み取りました。
\`\`\`json
{"date": "2026-12-13", "items": [
  {"name": "玉ねぎ", "amount": 3, "unit": "個", "count": 1, "confidence": "high", "receipt_text": "タマネギ3コ"},
  {"name": "豚こま肉", "amount": "250g", "count": 2, "confidence": "high", "receipt_text": "ブタコマ"},
  {"name": "鶏むね肉", "amount": null, "unit": "g", "confidence": "low", "receipt_text": "トリムネ", "question": "量は？"},
  {"name": "", "amount": 1, "confidence": "high", "receipt_text": "ｶﾞｯﾂ"}
]}
\`\`\``;
  it("自信のない行・欠けている行だけ確認に回す", () => {
    const r = parseReceiptResponse(reply);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.date).toBe("2026-12-13");
    expect(r.value.rows.map((x) => x.low)).toEqual([false, false, true, true]);
    expect(r.value.rows[1]).toMatchObject({ amount: 250, unit: "g", count: 2 });
    expect(r.value.rows[3].question).toMatch("食材名");
  });
  it("登録の量は 量×個数。量や名前が空なら登録できない", () => {
    const r = parseReceiptResponse(reply);
    if (!r.ok) throw new Error("読み取り失敗");
    expect(rowToItemInput(r.value.rows[0])).toEqual({ name: "玉ねぎ", amount: 3, unit: "個", count: null });
    expect(rowToItemInput(r.value.rows[1])).toEqual({ name: "豚こま肉", amount: 500, unit: "g", count: 2 });
    expect(rowToItemInput(r.value.rows[2])).toBeNull();
  });
  it("おかしな返答は分かる言葉のエラー", () => {
    const r = parseReceiptResponse('{"days": []}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch("食材の一覧");
  });
});

describe("最近食べていない食材の扱い", () => {
  it("記録が1件もないうちは何も返さない（理由の文にも出さない）", () => {
    expect(notRecentlyEaten(dataWith([], { buyStats: { 納豆: { count: 1, amount: 3, unit: "パック" } } }), TODAY)).toEqual([]);
    const plan = buildTrialPlan(potatoOnion(), TODAY, { days: 3, perDay: 2, allowShopping: true });
    expect(allRecipes(plan).some((r) => r.why.includes("最近食べていない"))).toBe(false);
  });
});
