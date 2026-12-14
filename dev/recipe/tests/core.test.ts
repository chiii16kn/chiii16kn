// ============================================================
// 中心の処理（日付・名前・在庫・保存・期限・優先順位）のテストです。
// テストは「この入力なら、この結果になるはず」を書いたチェックリストです。
// `npm test` で全部まとめて確かめられます。
// ============================================================

import { describe, expect, it } from "vitest";
import { addDays, diffDays, isDateString, todayString } from "@/lib/dates";
import { canonicalName, sameIngredient } from "@/lib/normalize";
import { addItem, applyUsages, convertAmount, createItem, subtract, updateItem, validateItemInput } from "@/lib/inventory";
import { emptyData, exportData, importData, loadData, saveData, STORAGE_KEY } from "@/lib/storage";
import { autoBaseDays, computeExpiry } from "@/lib/shelfLife";
import { prioritize, urgencyLabel, urgencyOf } from "@/lib/priority";
import { quickCandidates, recordBuy } from "@/lib/quickAdd";
import type { Ingredient } from "@/lib/types";

/** テスト用の食材を手早く作ります */
function item(over: Partial<Ingredient> = {}): Ingredient {
  return {
    ...createItem({ name: "玉ねぎ", amount: 3, unit: "個", purchasedOn: "2026-12-01" }),
    ...over,
  };
}

describe("日付", () => {
  it("日数を足し引きできる（月・年またぎも）", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-12-14", "2026-12-20")).toBe(6);
    expect(diffDays("2026-12-14", "2026-12-10")).toBe(-4);
  });
  it("存在しない日付をはじく", () => {
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2026-02-28")).toBe(true);
    expect(isDateString("12/14")).toBe(false);
  });
  it("今日の日付を端末の時刻で作る", () => {
    expect(todayString(new Date(2026, 11, 14, 0, 30))).toBe("2026-12-14");
  });
});

describe("食材名のゆれ", () => {
  it("ひらがな・カタカナ・漢字の違いを同じとみなす", () => {
    expect(sameIngredient("玉ねぎ", "タマネギ")).toBe(true);
    expect(sameIngredient("人参", "にんじん")).toBe(true);
    expect(sameIngredient("豚こま", "豚こま切れ肉")).toBe(true);
  });
  it("「ねぎ」と「玉ねぎ」は別の食材", () => {
    expect(sameIngredient("ねぎ", "玉ねぎ")).toBe(false);
    expect(canonicalName("国産玉ねぎ")).toBe(canonicalName("玉ねぎ"));
  });
  it("表にない名前は、含んでいれば同じとみなす", () => {
    expect(sameIngredient("さつまいも", "国産さつまいも")).toBe(true);
    expect(sameIngredient("牛肉", "牛乳")).toBe(false);
  });
});

describe("在庫の操作", () => {
  it("食材表から日持ちが自動で入る", () => {
    const x = createItem({ name: "もやし", amount: 200, unit: "g", purchasedOn: "2026-12-14" });
    expect(x.baseDays).toBe(1);
    expect(x.baseDaysSource).toBe("table");
    const y = createItem({ name: "謎の野菜", amount: 1, unit: "個", purchasedOn: "2026-12-14" });
    expect(y.baseDaysSource).toBe("default");
  });
  it("入力が空や0ならエラーの言葉を返す", () => {
    expect(validateItemInput({ name: "", amount: 1, unit: "個" })).toMatch("食材名");
    expect(validateItemInput({ name: "卵", amount: 0, unit: "個" })).toMatch("0より大きい");
    expect(validateItemInput({ name: "卵", amount: NaN, unit: "個" })).not.toBeNull();
    expect(validateItemInput({ name: "卵", amount: 10, unit: "個" })).toBeNull();
  });
  it("同じ日に買った同じ食材はまとめる・違う日は分ける", () => {
    let items = addItem([], item({ amount: 2 }));
    items = addItem(items, item({ amount: 1 }));
    expect(items).toHaveLength(1);
    expect(items[0].amount).toBe(3);
    items = addItem(items, item({ purchasedOn: "2026-12-05" }));
    expect(items).toHaveLength(2);
  });
  it("量を引く（0未満にならない・個数は割合で減る）", () => {
    const meat = item({ name: "豚こま肉", amount: 300, unit: "g", count: 3 });
    expect(subtract(meat, 150)).toMatchObject({ amount: 150, count: 2 });
    expect(subtract(meat, 500)).toMatchObject({ amount: 0, count: 0 });
    expect(subtract(item({ amount: 1 }), 0.3).amount).toBe(0.7); // 小数の誤差が出ない
  });
  it("まとめて引く（同じ食材を2回に分けて使っても合計で引く）", () => {
    const a = item({ id: "a", amount: 3 });
    const b = item({ id: "b", name: "にんじん", amount: 2, unit: "本" });
    const out = applyUsages([a, b], [
      { itemId: "a", amount: 1 },
      { itemId: "a", amount: 0.5 },
    ]);
    expect(out.find((x) => x.id === "a")!.amount).toBe(1.5);
    expect(out.find((x) => x.id === "b")!.amount).toBe(2);
  });
  it("単位の換算", () => {
    expect(convertAmount(1, "kg", "g")).toBe(1000);
    expect(convertAmount(200, "cc", "ml")).toBe(200);
    expect(convertAmount(1, "カップ", "ml")).toBe(200);
    expect(convertAmount(1, "個", "g")).toBeNull();
  });
  it("メモを書き換えたら、メモの日付が今日になる", () => {
    const x = item({ id: "x" });
    const [y] = updateItem([x], "x", { memo: "冷凍した" }, "2026-12-14");
    expect(y.memoOn).toBe("2026-12-14");
    const [z] = updateItem([y], "x", { amount: 1 }, "2026-12-20");
    expect(z.memoOn).toBe("2026-12-14"); // メモを変えていなければそのまま
  });
});

describe("期限の目安", () => {
  it("買った日 + 食材表の日数", () => {
    const e = computeExpiry(item({ purchasedOn: "2026-12-01", baseDays: 14, baseDaysSource: "table" }));
    expect(e.date).toBe("2026-12-15");
    expect(e.source).toBe("base");
    expect(e.reason).toMatch("最短目安");
  });
  it("「冷凍した」はメモの日から冷凍の日数", () => {
    const meat = createItem({ name: "鶏もも肉", amount: 300, unit: "g", purchasedOn: "2026-12-01" });
    const e = computeExpiry({ ...meat, memo: "冷凍した", memoOn: "2026-12-02" });
    expect(e.date).toBe("2026-12-16"); // 肉は14日
    expect(e.source).toBe("rule");
    expect(e.reason).toMatch("冷凍");
  });
  it("「解凍」は「冷凍」より優先して翌日まで", () => {
    const e = computeExpiry(item({ memo: "冷凍→解凍した", memoOn: "2026-12-10" }));
    expect(e.date).toBe("2026-12-11");
  });
  it("「開封」は元の期限より遅くならない", () => {
    const milk = item({ name: "牛乳", purchasedOn: "2026-12-01", baseDays: 5, memo: "開封した", memoOn: "2026-12-05" });
    expect(computeExpiry(milk).date).toBe("2026-12-06"); // 元の期限 12/6 と 12/7 の早いほう
  });
  it("ルールにないメモは相談が必要、相談結果があればそれを使う", () => {
    const x = item({ memo: "ベランダに置いた", memoOn: "2026-12-10" });
    expect(computeExpiry(x).needsAdvice).toBe(true);
    const advised = { ...x, memoAdvice: { memo: "ベランダに置いた", days: 1, from: "memo" as const, reason: "常温のため" } };
    expect(computeExpiry(advised)).toMatchObject({ date: "2026-12-11", source: "claude", needsAdvice: false });
    // メモを変えたら古い相談結果は使わない
    expect(computeExpiry({ ...advised, memo: "台所に置いた" }).source).toBe("base");
  });
  it("手で入れた日付がいちばん優先", () => {
    const e = computeExpiry(item({ memo: "冷凍した", expiryManual: "2026-12-03" }));
    expect(e).toMatchObject({ date: "2026-12-03", source: "manual" });
  });
  it("表にない食材は短めの仮の日数", () => {
    expect(autoBaseDays("ドラゴンフルーツ").days).toBe(3);
  });
});

describe("使う順", () => {
  it("期限が近い順、同じなら買ってから長い順", () => {
    const a = item({ id: "a", name: "A", purchasedOn: "2026-12-10", baseDays: 5 }); // 12/15
    const b = item({ id: "b", name: "B", purchasedOn: "2026-12-12", baseDays: 1 }); // 12/13
    const c = item({ id: "c", name: "C", purchasedOn: "2026-12-05", baseDays: 10 }); // 12/15（古い）
    const order = prioritize([a, b, c], "2026-12-14").map((p) => p.item.id);
    expect(order).toEqual(["b", "c", "a"]);
  });
  it("段階と言葉", () => {
    expect(urgencyOf(-1)).toBe("over");
    expect(urgencyOf(0)).toBe("today");
    expect(urgencyOf(2)).toBe("soon");
    expect(urgencyOf(5)).toBe("ok");
    expect(urgencyLabel(-2)).toBe("目安を2日過ぎています");
    expect(urgencyLabel(3)).toBe("あと3日が目安");
  });
});

describe("保存とバックアップ", () => {
  /** localStorage の代わりになる、テスト用の入れ物 */
  function fakeStorage() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  }
  it("保存して読み込むと同じ中身に戻る", () => {
    const s = fakeStorage();
    const data = { ...emptyData(), items: [item()] };
    expect(saveData(s, data)).toBeNull();
    expect(loadData(s).data.items[0].name).toBe("玉ねぎ");
  });
  it("壊れた保存データでも止まらず、分かる言葉で知らせる", () => {
    const s = fakeStorage();
    s.m.set(STORAGE_KEY, "{こわれた");
    const r = loadData(s);
    expect(r.data.items).toEqual([]);
    expect(r.error).toMatch("読み込めませんでした");
  });
  it("保存に失敗したら分かる言葉で知らせる", () => {
    const err = saveData({ setItem: () => { throw new Error("quota"); } }, emptyData());
    expect(err).toMatch("保存できませんでした");
  });
  it("書き出し → 読み込みで元に戻る", () => {
    const data = { ...emptyData(), items: [item()], settings: { dislikes: ["セロリ"], allergies: ["えび"] } };
    const r = importData(exportData(data));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.items[0].name).toBe("玉ねぎ");
      expect(r.data.settings.allergies).toEqual(["えび"]);
    }
  });
  it("おかしなバックアップは読み込まずにエラーの言葉を返す", () => {
    expect(importData("").ok).toBe(false);
    expect(importData("hello").ok).toBe(false);
    expect(importData('{"foo":1}').ok).toBe(false);
  });
  it("一部の項目が壊れていても、使える食材は残す", () => {
    const r = importData(JSON.stringify({ items: [{ name: "卵", amount: "たくさん" }, { amount: 3 }, null] }));
    expect(r.ok && r.data.items.map((x) => x.name)).toEqual(["卵"]);
  });
});

describe("よく買う食材", () => {
  it("買った回数の多い順に出て、前回の量を覚えている", () => {
    let stats = recordBuy({}, "納豆", 3, "パック");
    stats = recordBuy(stats, "さつまいも", 2, "本");
    stats = recordBuy(stats, "さつまいも", 1, "本");
    const c = quickCandidates(stats);
    expect(c[0]).toEqual({ name: "さつまいも", amount: 1, unit: "本" });
    expect(c[1].name).toBe("納豆");
    // 食材表のおすすめでも埋まるが、納豆は重ならない
    expect(c.filter((x) => x.name === "納豆")).toHaveLength(1);
  });
});
