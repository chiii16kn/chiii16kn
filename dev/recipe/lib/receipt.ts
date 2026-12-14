// ============================================================
// レシート読み取りの依頼文と、その返答の読み取りです。
//
// 流れ：Claudeアプリにレシートの写真と依頼文を送る → 返答を貼る →
//       自信のない行（confidence: "low"）だけ利用者に確認してもらう → 一覧で直して登録
// 写真の読み取りは Claude アプリ（Proプランの範囲）で行うので、このアプリに費用はかかりません。
// ============================================================

import { isDateString } from "./dates";
import { extractJson } from "./extractJson";
import { parseAmount, type ParseResult } from "./planParse";
import { findFood } from "./foodData";
import { newId } from "./ids";
import type { DateString } from "./types";

export function buildReceiptPrompt(today: DateString): string {
  return `添付したレシートの写真から、食材（冷蔵庫に入れる食べ物）だけを読み取ってください。今日は ${today} です。

## お願い
- 日用品・調味料・お菓子・飲み物・袋代・割引の行などは除いてください（迷う物は含めて confidence を "low" に）。
- 商品名は「玉ねぎ」「豚こま肉」のように、家庭で使う一般的な食材名に直してください（ブランド名や産地は不要）。
- amount と unit は、レシートや商品名から分かる量にしてください（例：「玉ねぎ 3個入」→ 3・個、「豚こま 250g」→ 250・g）。分からなければ、一般的な1パック分の量を入れて confidence を "low" にしてください。
- 同じ商品を2つ買った場合は count を 2 にしてください。
- 読み取りや食材名に少しでも自信がない行は confidence を "low" にし、question に確認したいことを短く書いてください。
- receipt_text には、レシートに書かれていた文字をそのまま入れてください。
- 日付が読めたら date に "YYYY-MM-DD" で入れてください（読めなければ null）。

## 返答の形式（重要）
アプリが自動で読み取るため、次の形のJSONだけを \`\`\`json と \`\`\` で囲んで返してください。
\`\`\`json
{
  "date": "2026-12-14",
  "items": [
    { "name": "玉ねぎ", "amount": 3, "unit": "個", "count": 1, "confidence": "high", "receipt_text": "タマネギ 3コ", "question": "" },
    { "name": "鶏むね肉", "amount": 300, "unit": "g", "count": 1, "confidence": "low", "receipt_text": "トリムネ", "question": "量が読み取れませんでした。何gでしたか？" }
  ]
}
\`\`\``;
}

/** 確認画面の1行 */
export interface ReceiptRow {
  key: string;
  name: string;
  amount: number | null;
  unit: string;
  count: number;
  /** 自信がない行（確認が必要） */
  low: boolean;
  /** レシートの文字 */
  raw: string;
  /** 確認したいこと */
  question: string;
  /** 登録するか */
  include: boolean;
}

export interface ReceiptResult {
  date: DateString | null;
  rows: ReceiptRow[];
}

export function parseReceiptResponse(text: string): ParseResult<ReceiptResult> {
  const ex = extractJson(text);
  if (!ex.ok) return { ok: false, error: ex.message, hint: ex.hint };
  const root = ex.value as Record<string, unknown>;
  const list = Array.isArray(root) ? root : Array.isArray(root.items) ? root.items : null;
  if (!list) {
    return {
      ok: false,
      error: "返答に食材の一覧（items）が見つかりませんでした。",
      hint: "レシート読み取り用の依頼文と、レシートの写真を一緒に送ったか確認してください。",
    };
  }
  const warnings: string[] = [];
  const rows: ReceiptRow[] = [];
  for (const v of list) {
    if (typeof v !== "object" || v === null) continue;
    const o = v as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim() : "";
    const a = parseAmount(o.amount);
    const unit = (typeof o.unit === "string" && o.unit.trim()) || a.unitFromText || findFood(name)?.unit || "個";
    const count = typeof o.count === "number" && o.count >= 1 ? Math.round(o.count) : 1;
    const question = typeof o.question === "string" ? o.question.trim() : "";
    // Claude が自信なしとした行に加えて、名前や量が欠けている行も確認に回します
    const low = o.confidence !== "high" || !name || a.amount === null || a.amount <= 0;
    rows.push({
      key: newId(),
      name,
      amount: a.amount,
      unit,
      count,
      low,
      raw: typeof o.receipt_text === "string" ? o.receipt_text : "",
      question: question || (!name ? "食材名が読み取れませんでした" : a.amount === null ? "量が読み取れませんでした" : ""),
      include: true,
    });
  }
  if (rows.length === 0) {
    return { ok: false, error: "食材が1つも読み取れませんでした。", hint: "写真が暗い・斜めの場合は、撮り直して送ってみてください。" };
  }
  const date = isDateString(root.date) ? root.date : null;
  if (root.date && !date) warnings.push("日付が読み取れなかったため、今日にしています");
  return { ok: true, value: { date, rows }, warnings };
}

/**
 * 登録用に、1行の量を「量 × 個数」にします（例：200g を2パック → 400g）。
 * 確認が済んでいない行（名前や量が空）は null を返します。
 */
export function rowToItemInput(row: ReceiptRow): { name: string; amount: number; unit: string; count: number | null } | null {
  if (!row.name.trim() || row.amount === null || !(row.amount > 0)) return null;
  const unit = row.unit || "個";
  // 個数（パック数）は、g・ml で量る物か2つ以上買った物だけ記録します（「3個 1パック」のような分かりにくい表示を避けるため）
  const count = row.count > 1 || unit === "g" || unit === "ml" ? row.count : null;
  return { name: row.name.trim(), amount: Math.round(row.amount * row.count * 100) / 100, unit, count };
}
