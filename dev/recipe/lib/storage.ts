// ============================================================
// データの保存・読み込み・バックアップを担当するファイルです。
//
// 保存先は localStorage（ローカルストレージ）です。
// ブラウザがサイトごとに用意してくれる「小さな引き出し」で、
// アプリを閉じても中身が残ります。サーバーに送らないので無料で、外にも漏れません。
// ただし、iPhoneで「履歴とWebサイトデータを消去」すると消えるので、
// 書き出し（バックアップ）を用意しています。
// ============================================================

import { isDateString, todayString } from "./dates";
import { newId } from "./ids";
import type { AppData, FlowState, FlowStep, FoodEvent, Ingredient, MealRecord, Plan, Recipe, RecipeKind, ShoppingItem } from "./types";

/** 引き出しに付ける名札。末尾の v1 はデータの形の版です */
export const STORAGE_KEY = "recipe-app:v1";

export function emptyData(): AppData {
  return {
    version: 1,
    items: [],
    settings: { dislikes: [], allergies: [] },
    history: [],
    buyStats: {},
    plan: null,
    shopping: [],
    saved: [],
    foodLog: [],
    flow: null,
  };
}

// ------------------------------------------------------------
// 読み込んだデータの点検
// 保存データやバックアップファイルは、壊れていたり古い形だったりすることがあります。
// 1項目ずつ確かめ、おかしい物は直すか捨てて、アプリが止まらないようにします。
// ------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];

function cleanItem(v: unknown): Ingredient | null {
  if (!isObj(v) || !str(v.name).trim()) return null;
  const today = todayString();
  const purchasedOn = isDateString(v.purchasedOn) ? v.purchasedOn : today;
  const advice = isObj(v.memoAdvice) ? v.memoAdvice : null;
  const src = v.baseDaysSource;
  return {
    id: str(v.id) || newId(),
    name: str(v.name).trim(),
    amount: Math.max(0, num(v.amount, 1)),
    unit: str(v.unit, "個") || "個",
    count: typeof v.count === "number" && Number.isFinite(v.count) ? v.count : null,
    purchasedOn,
    memo: str(v.memo),
    memoOn: isDateString(v.memoOn) ? v.memoOn : purchasedOn,
    baseDays: Math.max(0, Math.round(num(v.baseDays, 3))),
    baseDaysSource: src === "table" || src === "default" || src === "manual" ? src : "manual",
    expiryManual: isDateString(v.expiryManual) ? v.expiryManual : null,
    memoAdvice:
      advice && typeof advice.days === "number"
        ? {
            memo: str(advice.memo),
            days: Math.max(0, Math.round(advice.days)),
            from: advice.from === "purchase" ? "purchase" : "memo",
            reason: str(advice.reason),
          }
        : null,
  };
}

function cleanMeal(v: unknown): MealRecord | null {
  if (!isObj(v) || !isDateString(v.date)) return null;
  return { id: str(v.id) || newId(), date: v.date, recipeName: str(v.recipeName), ingredients: strList(v.ingredients) };
}

function cleanShopping(v: unknown): ShoppingItem | null {
  if (!isObj(v) || !str(v.name).trim()) return null;
  return {
    id: str(v.id) || newId(),
    name: str(v.name),
    amount: typeof v.amount === "number" ? v.amount : null,
    unit: str(v.unit),
    forRecipe: str(v.forRecipe),
    checked: v.checked === true,
  };
}

const KINDS: RecipeKind[] = ["主菜", "副菜", "汁物", "主食"];

/** 保存したレシピ1つ分を点検します */
export function cleanRecipe(v: unknown): Recipe | null {
  if (!isObj(v) || !str(v.name).trim()) return null;
  const ingredients = (Array.isArray(v.ingredients) ? v.ingredients : [])
    .filter(isObj)
    .filter((i) => str(i.name).trim() !== "")
    .map((i) => {
      const alts = strList(i.alts);
      return {
        name: str(i.name).trim(),
        amount: typeof i.amount === "number" && Number.isFinite(i.amount) && i.amount > 0 ? i.amount : null,
        unit: str(i.unit),
        ...(alts.length ? { alts } : {}),
      };
    });
  const kind = KINDS.find((k) => k === v.kind);
  return {
    id: str(v.id) || newId(),
    name: str(v.name).trim(),
    minutes: typeof v.minutes === "number" && Number.isFinite(v.minutes) ? v.minutes : null,
    ingredients,
    steps: strList(v.steps),
    why: str(v.why),
    ...(kind ? { kind } : {}),
    ...(typeof v.servings === "number" && v.servings >= 1 && v.servings <= 6 ? { servings: Math.round(v.servings) } : {}),
  };
}

function cleanEvent(v: unknown): FoodEvent | null {
  if (!isObj(v) || !isDateString(v.date) || !str(v.name).trim()) return null;
  if (v.kind !== "used" && v.kind !== "wasted") return null;
  const value = typeof v.value === "number" && Number.isFinite(v.value) && v.value >= 0 ? Math.round(v.value) : undefined;
  return { id: str(v.id) || newId(), date: v.date, name: str(v.name), kind: v.kind, ...(value !== undefined ? { value } : {}) };
}

/** 中身がおかしい値から、使える形のデータを作り直します */
export function sanitizeData(raw: unknown): AppData {
  const base = emptyData();
  if (!isObj(raw)) return base;
  const settings = isObj(raw.settings) ? raw.settings : {};
  const stats: AppData["buyStats"] = {};
  if (isObj(raw.buyStats)) {
    for (const [k, v] of Object.entries(raw.buyStats)) {
      if (isObj(v) && typeof v.count === "number") {
        stats[k] = { count: v.count, amount: num(v.amount, 1), unit: str(v.unit, "個") || "個" };
      }
    }
  }
  return {
    version: 1,
    items: (Array.isArray(raw.items) ? raw.items : []).map(cleanItem).filter((x): x is Ingredient => x !== null),
    settings: {
      dislikes: strList(settings.dislikes),
      allergies: strList(settings.allergies),
      ...(typeof settings.servings === "number" && Number.isFinite(settings.servings)
        ? { servings: Math.min(6, Math.max(1, Math.round(settings.servings))) }
        : {}),
      ...(isDateString(settings.lastBackup) ? { lastBackup: settings.lastBackup } : {}),
    },
    history: (Array.isArray(raw.history) ? raw.history : []).map(cleanMeal).filter((x): x is MealRecord => x !== null),
    buyStats: stats,
    // 献立は形が複雑なので、最低限の形が合っていればそのまま使います
    plan: isObj(raw.plan) && Array.isArray(raw.plan.days) ? (raw.plan as unknown as Plan) : null,
    shopping: (Array.isArray(raw.shopping) ? raw.shopping : [])
      .map(cleanShopping)
      .filter((x): x is ShoppingItem => x !== null),
    // 古い版のデータには無い項目なので、無ければ空のリストにします
    saved: (Array.isArray(raw.saved) ? raw.saved : []).map(cleanRecipe).filter((x): x is Recipe => x !== null),
    foodLog: (Array.isArray(raw.foodLog) ? raw.foodLog : []).map(cleanEvent).filter((x): x is FoodEvent => x !== null),
    flow: cleanFlow(raw.flow),
  };
}

const FLOW_STEPS: FlowStep[] = ["add", "decide", "shop", "cook", "tidy"];

/** 「今の段階」を点検します。おかしければ null（続きは出さない） */
function cleanFlow(v: unknown): FlowState | null {
  if (!isObj(v) || !FLOW_STEPS.includes(v.step as FlowStep) || !isDateString(v.on)) return null;
  return {
    step: v.step as FlowStep,
    recipeId: typeof v.recipeId === "string" ? v.recipeId : null,
    recipeName: typeof v.recipeName === "string" ? v.recipeName : null,
    itemIds: strList(v.itemIds),
    on: v.on,
  };
}

// ------------------------------------------------------------
// localStorage への保存と読み込み
// ------------------------------------------------------------

/** 端末から読み込みます。何も保存されていなければ空のデータを返します */
export function loadData(storage: Pick<Storage, "getItem">): { data: AppData; error: string | null } {
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return { data: emptyData(), error: null };
    return { data: sanitizeData(JSON.parse(text)), error: null };
  } catch {
    return {
      data: emptyData(),
      error: "保存されていたデータを読み込めませんでした。バックアップがあれば「設定」から読み込んでください。",
    };
  }
}

/** 端末に保存します。失敗したら分かる言葉のメッセージを返します */
export function saveData(storage: Pick<Storage, "setItem">, data: AppData): string | null {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return null;
  } catch {
    return "端末に保存できませんでした。プライベートブラウズ中か、端末の空き容量が足りない可能性があります。";
  }
}

// ------------------------------------------------------------
// バックアップ（書き出し・読み込み）
// ------------------------------------------------------------

/** バックアップ用の文字列を作ります（人が読めるように字下げします） */
export function exportData(data: AppData): string {
  return JSON.stringify({ app: "recipe-app", exportedAt: new Date().toISOString(), data }, null, 2);
}

/** バックアップの文字列を読み込みます */
export function importData(text: string): { ok: true; data: AppData } | { ok: false; error: string } {
  if (!text.trim()) return { ok: false, error: "バックアップの中身が空です。" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "バックアップの形式が読み取れません。このアプリで書き出したファイルか確認してください。" };
  }
  // 書き出した形 { app, data } と、データそのもの の両方を受け付けます
  const raw = isObj(parsed) && isObj(parsed.data) ? parsed.data : parsed;
  if (!isObj(raw) || !Array.isArray(raw.items)) {
    return { ok: false, error: "このアプリのバックアップではないようです（食材の一覧が見つかりません）。" };
  }
  return { ok: true, data: sanitizeData(raw) };
}
