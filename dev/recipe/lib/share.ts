// ============================================================
// LINE などへ送る文章を作る・送る処理です。
//   ・planText：献立を「1日目：○○・△△」のような短い文にする
//   ・shareText：スマホの「共有」画面を開く（無いときはコピー）
// ============================================================

import { addDays, formatShort } from "./dates";
import { buyLabel } from "./planUtils";
import type { Plan } from "./types";

/** 献立を、家族や同居人に送れる短い文にします */
export function planText(plan: Plan): string {
  const lines = ["🍚 献立（めぐるごはん）"];
  for (const d of plan.days) {
    const date = formatShort(addDays(plan.createdOn, d.day - 1));
    const names = d.recipes.map((r) => (plan.doneRecipeIds.includes(r.id) ? `${r.name}✓` : r.name));
    lines.push(`${d.day}日目（${date}）：${names.join("・")}`);
  }
  if (plan.shopping.length) {
    lines.push("", "🛒 買い足す物");
    for (const s of plan.shopping) lines.push(`・${s.name} ${buyLabel(s.name, s.amount, s.unit)}`);
  }
  return lines.join("\n");
}

/**
 * 共有の画面を開きます。使えないブラウザではコピーします。
 * 戻り値：shared=送った / copied=コピーした / cancel=共有画面を閉じた / error=失敗
 */
export async function shareText(text: string): Promise<"shared" | "copied" | "cancel" | "error"> {
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({ text });
      return "shared";
    }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return "cancel";
    return "error";
  }
}
