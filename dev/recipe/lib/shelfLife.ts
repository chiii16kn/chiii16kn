// ============================================================
// 消費期限（の目安）を計算するファイルです。
//
// 期限は次の順で決めます。上にあるものほど優先です。
//   1. 手で入力した日付（パッケージの表示を写した場合など）
//   2. 一言メモのルール（「冷凍した」「開封した」など、よくある言葉）
//   3. Claude に相談したメモの反映結果（ルールで分からないメモ用）
//   4. 買った日 + 食材表の日数
// どの理由で決まったかを reason に入れ、画面に表示します。
// ============================================================

import { addDays, minDate } from "./dates";
import { DEFAULT_DAYS, FROZEN_DAYS, findFood, type FoodCategory } from "./foodData";
import type { DateString, Ingredient } from "./types";

export interface ExpiryResult {
  /** 期限の目安の日付 */
  date: DateString;
  /** なぜその日付になったか（画面に表示します） */
  reason: string;
  /** どの方法で決まったか */
  source: "manual" | "rule" | "claude" | "base";
  /** メモがあるのにルールで判断できず、Claude への相談がまだ必要か */
  needsAdvice: boolean;
}

/** 食材名から、自動で入れる日持ちの日数を決めます */
export function autoBaseDays(name: string): { days: number; source: "table" | "default" } {
  const food = findFood(name);
  return food ? { days: food.days, source: "table" } : { days: DEFAULT_DAYS, source: "default" };
}

function categoryOf(name: string): FoodCategory {
  return findFood(name)?.category ?? "その他";
}

/** 一言メモのルール1つ分 */
interface MemoRule {
  /** この言葉が含まれていたら当てはめます */
  pattern: RegExp;
  /** 期限を計算します。base は「買った日 + 日数」の期限です */
  apply: (item: Ingredient, base: DateString) => { date: DateString; reason: string };
}

/**
 * よくあるメモのルール。上から順に調べ、最初に当てはまったものを使います。
 * 「解凍」を「冷凍」より先に置いているのは、「冷凍→解凍した」のようなメモで
 * 新しい状態（解凍）を優先するためです。
 */
export const MEMO_RULES: MemoRule[] = [
  {
    pattern: /解凍/,
    apply: (item) => ({
      date: addDays(item.memoOn, 1),
      reason: "解凍した物は再冷凍せず、メモを書いた日の翌日までに使う目安にしました",
    }),
  },
  {
    pattern: /冷凍/,
    apply: (item) => {
      const days = FROZEN_DAYS[categoryOf(item.name)];
      return {
        date: addDays(item.memoOn, days),
        reason: `冷凍したため、家庭の冷凍庫での目安（メモを書いた日から${days}日）にしました`,
      };
    },
  },
  {
    pattern: /茹で|ゆで|加熱|焼い|煮|炒め|調理|作り置き|残り物|下味/,
    apply: (item) => ({
      date: addDays(item.memoOn, 2),
      reason: "調理・加熱した物は傷みやすいため、メモを書いた日から2日を目安にしました",
    }),
  },
  {
    pattern: /開封|開けた|切った|カット|使いかけ|半分/,
    apply: (item, base) => ({
      // 元の期限より遅くはしません（開封で日持ちが延びることはないため）
      date: minDate(base, addDays(item.memoOn, 2)),
      reason: "開封・カットした物は傷みやすいため、メモを書いた日から2日を目安にしました（元の目安より遅くはしません）",
    }),
  },
  {
    pattern: /冷蔵|野菜室|チルド/,
    apply: (_item, base) => ({
      date: base,
      reason: "冷蔵での保存は、通常の目安のままにしました",
    }),
  },
];

/** メモがルールのどれかに当てはまるか */
export function matchMemoRule(memo: string): MemoRule | null {
  if (!memo.trim()) return null;
  return MEMO_RULES.find((r) => r.pattern.test(memo)) ?? null;
}

/** 食材1つの期限の目安を計算します */
export function computeExpiry(item: Ingredient): ExpiryResult {
  const base = addDays(item.purchasedOn, item.baseDays);
  const baseReason =
    item.baseDaysSource === "manual"
      ? `買った日から${item.baseDays}日（手で入力した日数）`
      : item.baseDaysSource === "table"
        ? `買った日から${item.baseDays}日（「${findFood(item.name)?.name ?? item.name}」の冷蔵での最短目安）`
        : `買った日から${item.baseDays}日（食材表にないため、短めの仮の日数）`;

  // 1. 手で入力した日付
  if (item.expiryManual) {
    return { date: item.expiryManual, reason: "手で入力した日付です", source: "manual", needsAdvice: false };
  }

  const memo = item.memo.trim();
  // 2. メモのルール
  const rule = matchMemoRule(memo);
  if (rule) {
    const r = rule.apply(item, base);
    return { ...r, reason: `メモ「${memo}」より：${r.reason}`, source: "rule", needsAdvice: false };
  }

  // 3. Claude に相談した結果（メモが相談したときと同じ場合だけ使います）
  if (memo && item.memoAdvice && item.memoAdvice.memo === item.memo) {
    const a = item.memoAdvice;
    const start = a.from === "memo" ? item.memoOn : item.purchasedOn;
    return {
      date: addDays(start, a.days),
      reason: `メモ「${memo}」についてClaudeに相談した結果：${a.reason}`,
      source: "claude",
      needsAdvice: false,
    };
  }

  // 4. 買った日 + 日数
  return { date: base, reason: baseReason, source: "base", needsAdvice: memo !== "" };
}
