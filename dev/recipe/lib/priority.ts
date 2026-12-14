// ============================================================
// 「どの食材から使うか」の順番を決めるファイルです。
// ・主：期限の目安までの残り日数（少ないほど先）
// ・補助：買ってからの経過日数（残り日数が同じなら、古いほど先）
// ============================================================

import { diffDays } from "./dates";
import { computeExpiry, type ExpiryResult } from "./shelfLife";
import type { DateString, Ingredient } from "./types";

export interface PrioritizedItem {
  item: Ingredient;
  expiry: ExpiryResult;
  /** 期限の目安まであと何日か（0=今日まで、マイナス=過ぎている） */
  daysLeft: number;
  /** 買ってから何日たったか */
  daysSincePurchase: number;
}

/** 在庫を「使う順」に並べます */
export function prioritize(items: Ingredient[], today: DateString): PrioritizedItem[] {
  return items
    .map((item) => {
      const expiry = computeExpiry(item);
      return {
        item,
        expiry,
        daysLeft: diffDays(today, expiry.date),
        daysSincePurchase: diffDays(item.purchasedOn, today),
      };
    })
    .sort(
      (a, b) =>
        a.daysLeft - b.daysLeft || // 主：残り日数が少ない順
        b.daysSincePurchase - a.daysSincePurchase || // 補助：買ってから長い順
        a.item.name.localeCompare(b.item.name, "ja"), // 最後に名前順（並びが毎回同じになるように）
    );
}

export type Urgency = "over" | "today" | "soon" | "ok";

/** 残り日数から、急ぎ具合の段階を決めます（画面の色分けに使います） */
export function urgencyOf(daysLeft: number): Urgency {
  if (daysLeft < 0) return "over";
  if (daysLeft === 0) return "today";
  if (daysLeft <= 2) return "soon";
  return "ok";
}

/** 画面に出す短い言葉 */
export function urgencyLabel(daysLeft: number): string {
  if (daysLeft < 0) return `目安を${-daysLeft}日過ぎています`;
  if (daysLeft === 0) return "今日までが目安";
  return `あと${daysLeft}日が目安`;
}
