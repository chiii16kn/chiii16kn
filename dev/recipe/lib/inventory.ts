// ============================================================
// 在庫（冷蔵庫の中身）を操作する処理をまとめたファイルです。
//
// ここの関数は、元のデータを書き換えずに「新しいリスト」を返します。
// たとえるなら、ノートに直接消しゴムをかけるのではなく、
// 直したページを新しく書いて差し替えるやり方です。
// React（画面の部品）は「差し替わった」ことで変化に気づき、画面を描き直します。
// ============================================================

import { canonicalName, sameIngredient } from "./normalize";
import { autoBaseDays } from "./shelfLife";
import { newId } from "./ids";
import type { DateString, Ingredient } from "./types";

/** 新しい食材を作るときに必要な項目（残りは自動で入れます） */
export interface NewItemInput {
  name: string;
  amount: number;
  unit: string;
  count?: number | null;
  purchasedOn: DateString;
  memo?: string;
  /** 日持ちの日数を手で決める場合 */
  baseDays?: number;
}

/** 入力から食材データを作ります。日持ちの日数は食材表から自動で入れます */
export function createItem(input: NewItemInput): Ingredient {
  const auto = autoBaseDays(input.name);
  const manual = input.baseDays !== undefined && input.baseDays !== auto.days;
  return {
    id: newId(),
    name: input.name.trim(),
    amount: roundAmount(input.amount),
    unit: input.unit.trim() || "個",
    count: input.count ?? null,
    purchasedOn: input.purchasedOn,
    memo: (input.memo ?? "").trim(),
    memoOn: input.purchasedOn,
    baseDays: manual ? input.baseDays! : auto.days,
    baseDaysSource: manual ? "manual" : auto.source,
    expiryManual: null,
    memoAdvice: null,
  };
}

/** 入力の誤りを調べます。問題がなければ null、あれば分かる言葉のメッセージを返します */
export function validateItemInput(input: { name: string; amount: number; unit: string }): string | null {
  if (!input.name.trim()) return "食材名を入れてください";
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "量は0より大きい数を入れてください";
  if (input.amount > 100000) return "量が大きすぎます。単位（g・個など）を確認してください";
  if (!input.unit.trim()) return "単位を入れてください";
  return null;
}

/**
 * 在庫に食材を加えます。
 * 同じ食材・同じ単位・同じ買った日・メモなしの物がすでにあれば、量を足して1つにまとめます。
 * 買った日が違う物は期限も違うので、別々に残します。
 */
export function addItem(items: Ingredient[], item: Ingredient): Ingredient[] {
  const same = items.find(
    (x) =>
      canonicalName(x.name) === canonicalName(item.name) &&
      x.unit === item.unit &&
      x.purchasedOn === item.purchasedOn &&
      !x.memo &&
      !item.memo &&
      !x.expiryManual,
  );
  if (!same) return [...items, item];
  return items.map((x) =>
    x.id === same.id
      ? {
          ...x,
          amount: roundAmount(x.amount + item.amount),
          count: x.count !== null || item.count !== null ? (x.count ?? 0) + (item.count ?? 0) : null,
        }
      : x,
  );
}

/** 食材1つを書き換えます。メモが変わったら「メモを書いた日」を今日にします */
export function updateItem(
  items: Ingredient[],
  id: string,
  patch: Partial<Ingredient>,
  today: DateString,
): Ingredient[] {
  return items.map((x) => {
    if (x.id !== id) return x;
    const next = { ...x, ...patch };
    if (patch.memo !== undefined && patch.memo.trim() !== x.memo) {
      next.memo = patch.memo.trim();
      next.memoOn = today;
    }
    return next;
  });
}

export function removeItem(items: Ingredient[], id: string): Ingredient[] {
  return items.filter((x) => x.id !== id);
}

/** 小数の計算で出る 0.30000000000000004 のような誤差を、小数第2位で丸めて消します */
export function roundAmount(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * 食材から量を引きます。量は0未満になりません。
 * 個数（パック数など）は、残った量の割合に合わせて減らします（端数は切り上げ）。
 * 例：300g・3パック から 150g 使う → 150g・2パック（1.5を切り上げ）
 */
export function subtract(item: Ingredient, used: number): Ingredient {
  const amount = roundAmount(Math.max(0, item.amount - Math.max(0, used)));
  let count = item.count;
  if (count !== null && item.amount > 0) {
    count = amount === 0 ? 0 : Math.min(count, Math.ceil((count * amount) / item.amount));
  }
  return { ...item, amount, count };
}

/** 在庫の単位どうしで換算できる組み合わせ（量の単位 → 基準の単位と倍率） */
const UNIT_BASE: Record<string, { base: string; factor: number }> = {
  g: { base: "g", factor: 1 },
  グラム: { base: "g", factor: 1 },
  kg: { base: "g", factor: 1000 },
  ml: { base: "ml", factor: 1 },
  cc: { base: "ml", factor: 1 },
  ミリリットル: { base: "ml", factor: 1 },
  l: { base: "ml", factor: 1000 },
  リットル: { base: "ml", factor: 1000 },
  カップ: { base: "ml", factor: 200 },
};

function unitInfo(unit: string) {
  const u = unit.normalize("NFKC").trim().toLowerCase().replace("ℓ", "l");
  return UNIT_BASE[u] ?? { base: u, factor: 1 };
}

/**
 * 量を別の単位に換算します。換算できなければ null。
 * 例：convertAmount(1, "kg", "g") → 1000 / convertAmount(1, "個", "g") → null
 */
export function convertAmount(amount: number, from: string, to: string): number | null {
  const a = unitInfo(from);
  const b = unitInfo(to);
  if (a.base !== b.base) return null;
  return roundAmount((amount * a.factor) / b.factor);
}

/** 在庫から、名前が合っていて量が残っている食材をすべて探します（なければ空のリスト） */
export function findStock(items: Ingredient[], name: string): Ingredient[] {
  // 作り置き（「ほうれん草のおひたし（作り置き）」など）は、材料の「ほうれん草」としては使いません
  return items.filter((x) => x.amount > 0 && !isLeftoverDish(x) && sameIngredient(x.name, name));
}

/** 「作った」で使う量1つ分：どの在庫から、どれだけ引くか */
export interface Usage {
  itemId: string;
  amount: number;
}

/**
 * 使う量の一覧をまとめて在庫から引きます。
 * 戻り値の items は引いた後の在庫（量0の物も残します。片付けは「余りの整理」で行います）。
 */
export function applyUsages(items: Ingredient[], usages: Usage[]): Ingredient[] {
  return items.map((x) => {
    const total = usages.filter((u) => u.itemId === x.id).reduce((s, u) => s + u.amount, 0);
    return total > 0 ? subtract(x, total) : x;
  });
}

/**
 * 作り置き（作った料理の残り）か。
 * 作り置きは「そのまま食べる物」なので、レシピの材料としては使わず、
 * 「献立に入っていません」の知らせにも出しません。
 */
export function isLeftoverDish(item: Pick<Ingredient, "name" | "memo">): boolean {
  return /作り置き/.test(item.memo) || /（作り置き）/.test(item.name);
}

/** 作った料理の残りを、冷蔵庫に入れる形にします（メモ「作り置き」で、期限の目安は2日） */
export function leftoverDish(recipeName: string, portions: number, today: DateString): Ingredient {
  return createItem({ name: `${recipeName}（作り置き）`, amount: portions, unit: "食分", purchasedOn: today, memo: "作り置き", baseDays: 2 });
}
