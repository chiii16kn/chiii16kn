// ============================================================
// メモの反映について Claude に相談した返答を読み取り、食材に反映します。
// ============================================================

import { extractJson } from "./extractJson";
import type { ParseResult } from "./planParse";
import type { Ingredient, MemoAdvice } from "./types";

/** 返答から「食材の id → 相談結果」を作ります。知らない id や変な日数は外します */
export function parseMemoResponse(raw: string, items: Ingredient[]): ParseResult<Record<string, MemoAdvice>> {
  const ex = extractJson(raw);
  if (!ex.ok) return { ok: false, error: ex.message, hint: ex.hint };
  const root = ex.value as { items?: unknown };
  const list = Array.isArray(root) ? root : Array.isArray(root.items) ? root.items : null;
  if (!list) {
    return { ok: false, error: "返答に items（食材ごとの結果）が見つかりませんでした。", hint: "メモの相談用の依頼文の返答を貼っているか確認してください。" };
  }
  const result: Record<string, MemoAdvice> = {};
  const warnings: string[] = [];
  for (const v of list) {
    if (typeof v !== "object" || v === null) continue;
    const o = v as Record<string, unknown>;
    const item = items.find((x) => x.id === String(o.id ?? ""));
    if (!item) {
      warnings.push(`id「${String(o.id ?? "")}」の食材が見つからなかったため外しました`);
      continue;
    }
    // 「3日」のような文字でも数字を取り出します。数字がなければ（「不明」など）読み取れない扱いです
    const digits = typeof o.days === "string" ? o.days.normalize("NFKC").match(/\d+(?:\.\d+)?/) : null;
    const days = typeof o.days === "number" ? o.days : digits ? Number(digits[0]) : NaN;
    if (!Number.isFinite(days) || days < 0 || days > 400) {
      warnings.push(`「${item.name}」の日数が読み取れなかったため外しました`);
      continue;
    }
    result[item.id] = {
      memo: item.memo,
      days: Math.round(days),
      from: o.from === "purchase" ? "purchase" : "memo",
      reason: typeof o.reason === "string" && o.reason.trim() ? o.reason.trim() : "Claudeの目安",
    };
  }
  if (Object.keys(result).length === 0) {
    return { ok: false, error: "反映できる結果がありませんでした。", hint: warnings[0] ?? "依頼文をもう一度送ってみてください。" };
  }
  return { ok: true, value: result, warnings };
}
