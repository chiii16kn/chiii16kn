// ============================================================
// Claude の返答（献立の JSON）を点検して、アプリの献立データに変えます。
//
// Claude は依頼どおりの形で返してくれることが多いですが、
// 量が "1/2" のような文字列だったり、手順が1つの文章だったりと、
// 少しずつ違うことがあります。ここで「多少の違いは受け入れて直す」
// 「どうしても使えない所は外して、何を外したかを知らせる」をします。
// ============================================================

import { extractJson } from "./extractJson";
import { newId } from "./ids";
import type { DateString, Plan, PlanDay, Recipe, RecipeIngredient } from "./types";

export type ParseResult<T> = { ok: true; value: T; warnings: string[] } | { ok: false; error: string; hint: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/**
 * 量を数に直します。
 *   2 → 2 / "2" → 2 / "1/2" → 0.5 / "1と1/2" → 1.5 / "200g" → 200（単位は別に返す） / "少々" → null
 */
export function parseAmount(v: unknown): { amount: number | null; unitFromText: string } {
  if (typeof v === "number" && Number.isFinite(v)) return { amount: v >= 0 ? v : null, unitFromText: "" };
  if (typeof v !== "string") return { amount: null, unitFromText: "" };
  const s = v.normalize("NFKC").trim();
  const mixed = s.match(/^(\d+)\s*(?:と|\s)\s*(\d+)\/(\d+)\s*(.*)$/);
  if (mixed) return { amount: round(Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])), unitFromText: mixed[4].trim() };
  const frac = s.match(/^(\d+)\/(\d+)\s*(.*)$/);
  if (frac && Number(frac[2]) !== 0) return { amount: round(Number(frac[1]) / Number(frac[2])), unitFromText: frac[3].trim() };
  const dec = s.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  if (dec) return { amount: Number(dec[1]), unitFromText: dec[2].trim() };
  return { amount: null, unitFromText: s };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** 「15分」「約20」などから分数を取り出します */
function parseMinutes(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.round(v);
  const m = text(v).normalize("NFKC").match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function parseIngredient(v: unknown): RecipeIngredient | null {
  // "玉ねぎ 1個" のような文字列で来た場合も受け付けます
  if (typeof v === "string") {
    const m = v.normalize("NFKC").trim().match(/^(.+?)\s+([\d./と]+.*)$/);
    if (!m) return v.trim() ? { name: v.trim(), amount: null, unit: "適量" } : null;
    const a = parseAmount(m[2]);
    return { name: m[1].trim(), amount: a.amount, unit: a.unitFromText || "適量" };
  }
  if (!isObj(v)) return null;
  const name = text(v.name ?? v.食材 ?? v.item);
  if (!name) return null;
  const a = parseAmount(v.amount ?? v.quantity ?? v.量);
  let unit = text(v.unit ?? v.単位) || a.unitFromText;
  // 量が数でないとき（「少々」など）は、その言葉を単位の欄に入れて表示します
  if (a.amount === null && !unit) unit = text(v.amount) || "適量";
  return { name, amount: a.amount, unit: unit || "個" };
}

function parseSteps(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(text).filter(Boolean);
  // 1つの文章で来たら、改行や「1.」「①」で区切ります
  return text(v)
    .split(/\n|(?=\d+[.．)）])|(?=[①-⑳])/)
    .map((s) => s.replace(/^\s*(\d+[.．)）]|[①-⑳])\s*/, "").trim())
    .filter(Boolean);
}

function parseRecipe(v: unknown, warnings: string[], label: string): Recipe | null {
  if (!isObj(v)) {
    warnings.push(`${label}の形が読み取れなかったため外しました`);
    return null;
  }
  const name = text(v.name ?? v.料理名 ?? v.title);
  if (!name) {
    warnings.push(`${label}に料理名がなかったため外しました`);
    return null;
  }
  const rawIngs = Array.isArray(v.ingredients) ? v.ingredients : Array.isArray(v.材料) ? v.材料 : [];
  const ingredients = rawIngs.map(parseIngredient).filter((x): x is RecipeIngredient => x !== null);
  if (ingredients.length === 0) warnings.push(`「${name}」に材料が書かれていませんでした`);
  const steps = parseSteps(v.steps ?? v.手順 ?? v.instructions);
  if (steps.length === 0) warnings.push(`「${name}」に手順が書かれていませんでした`);
  return {
    id: newId(),
    name,
    minutes: parseMinutes(v.minutes ?? v.time ?? v.time_minutes ?? v.調理時間),
    ingredients,
    steps,
    why: text(v.why ?? v.reason ?? v.理由),
  };
}

/** Claude の返答（文字列）から献立を作ります */
export function parsePlanResponse(raw: string, today: DateString): ParseResult<Plan> {
  const ex = extractJson(raw);
  if (!ex.ok) return { ok: false, error: ex.message, hint: ex.hint };

  // { "plan": { "days": [...] } } のように一段深く包まれていても受け付けます
  let root: unknown = ex.value;
  if (isObj(root) && !Array.isArray(root.days) && isObj(root.plan)) root = root.plan;
  // 日のリストだけが返ってきた場合も受け付けます
  if (Array.isArray(root)) root = { days: root };
  if (!isObj(root) || !Array.isArray(root.days)) {
    return {
      ok: false,
      error: "読み取ったデータに献立（days）が見つかりませんでした。",
      hint: "別の依頼（レシート読み取りなど）の返答を貼っていないか確認してください。献立の依頼文をもう一度送ると直ることが多いです。",
    };
  }

  const warnings: string[] = [];
  const days: PlanDay[] = [];
  root.days.forEach((d, i) => {
    if (!isObj(d)) return;
    const dayNum = typeof d.day === "number" && d.day >= 1 ? Math.round(d.day) : i + 1;
    const list = Array.isArray(d.recipes) ? d.recipes : Array.isArray(d.dishes) ? d.dishes : [];
    const recipes = list
      .map((r, j) => parseRecipe(r, warnings, `${dayNum}日目の${j + 1}品目`))
      .filter((r): r is Recipe => r !== null);
    if (recipes.length) days.push({ day: dayNum, recipes });
  });
  days.sort((a, b) => a.day - b.day);

  if (days.length === 0) {
    return {
      ok: false,
      error: "献立の中に、使えるレシピが1つもありませんでした。",
      hint: "Claudeに「指定のJSON形式で、レシピを入れて出力し直してください」と送ってみてください。",
    };
  }

  const shopping = (Array.isArray(root.shopping) ? root.shopping : [])
    .map((s) => {
      const ing = parseIngredient(s);
      if (!ing) return null;
      return { name: ing.name, amount: ing.amount, unit: ing.unit, forRecipe: isObj(s) ? text(s.for ?? s.forRecipe ?? s.用途) : "" };
    })
    .filter((s): s is Plan["shopping"][number] => s !== null);

  return {
    ok: true,
    value: { createdOn: today, source: "claude", days, shopping, comment: text(root.comment), doneRecipeIds: [] },
    warnings,
  };
}
