// ============================================================
// 「記録」画面の計算です。
//   ・食材の行方（使い切った／捨てた）を残す
//   ・今月の「使い切り率」、作った回数、続けて自炊した日数
//   ・バッジ（小さな目標）
// 人気の食品ロス対策アプリでは「どれだけ無駄を減らせたか」が見えると続けやすい、
// という考え方が多いので、それをまねています。
// ============================================================

import { addDays, diffDays } from "./dates";
import { newId } from "./ids";
import type { AppData, DateString, FoodEvent } from "./types";

/** 記録を1件足します（残すのは最新の500件まで） */
export function logFood(log: FoodEvent[], name: string, kind: FoodEvent["kind"], date: DateString, value?: number): FoodEvent[] {
  const e: FoodEvent = { id: newId(), date, name, kind, ...(value !== undefined && value > 0 ? { value } : {}) };
  return [...log, e].slice(-500);
}

export interface MonthStats {
  /** 今月作った回数 */
  cooked: number;
  /** 今月使い切った食材の数 */
  used: number;
  /** 今月捨てた食材の数 */
  wasted: number;
  /** 使い切り率（0〜100）。記録がなければ null */
  rate: number | null;
  /** 今日（または昨日）まで、続けて自炊した日数 */
  streak: number;
}

const sameMonth = (a: DateString, b: DateString) => a.slice(0, 7) === b.slice(0, 7);

/** 今月の記録をまとめます */
export function monthStats(data: Pick<AppData, "history" | "foodLog">, today: DateString): MonthStats {
  const cooked = data.history.filter((m) => sameMonth(m.date, today)).length;
  const month = data.foodLog.filter((e) => sameMonth(e.date, today));
  const used = month.filter((e) => e.kind === "used").length;
  const wasted = month.filter((e) => e.kind === "wasted").length;
  const rate = used + wasted === 0 ? null : Math.round((used / (used + wasted)) * 100);
  return { cooked, used, wasted, rate, streak: cookStreak(data.history.map((m) => m.date), today) };
}

/**
 * 続けて自炊した日数。今日まだ作っていなくても、昨日まで続いていれば数えます
 * （朝に見て「0日」になるとがっかりするため）。
 */
export function cookStreak(dates: DateString[], today: DateString): number {
  const set = new Set(dates);
  let day = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export interface Badge {
  id: string;
  emoji: string;
  title: string;
  /** どうすればもらえるか */
  hint: string;
  got: boolean;
}

/** バッジの一覧（もらった物も、まだの物も） */
export function badges(data: Pick<AppData, "history" | "foodLog" | "saved">, today: DateString): Badge[] {
  const cooked = data.history.length;
  const used = data.foodLog.filter((e) => e.kind === "used").length;
  const best = bestStreak(data.history.map((m) => m.date));
  // 直近30日で、捨てた物が0で、使い切った物が5つ以上
  const recent = data.foodLog.filter((e) => diffDays(e.date, today) <= 30);
  const noWaste = recent.filter((e) => e.kind === "wasted").length === 0 && recent.filter((e) => e.kind === "used").length >= 5;
  return [
    { id: "first", emoji: "🍳", title: "はじめての自炊", hint: "「作った」を1回押す", got: cooked >= 1 },
    { id: "cook10", emoji: "🥄", title: "自炊10回", hint: "「作った」を10回押す", got: cooked >= 10 },
    { id: "cook30", emoji: "👩‍🍳", title: "自炊30回", hint: "「作った」を30回押す", got: cooked >= 30 },
    { id: "streak3", emoji: "🔥", title: "3日連続", hint: "3日続けて自炊する", got: best >= 3 },
    { id: "streak7", emoji: "🌈", title: "1週間連続", hint: "7日続けて自炊する", got: best >= 7 },
    { id: "use10", emoji: "♻️", title: "使い切り10品", hint: "食材を10回使い切る", got: used >= 10 },
    { id: "nowaste", emoji: "🌱", title: "捨てない30日", hint: "30日間、捨てずに5品以上使い切る", got: noWaste },
    { id: "saver", emoji: "⭐", title: "レシピ帳デビュー", hint: "レシピを1つ保存する", got: data.saved.length >= 1 },
  ];
}

/** これまでで一番長く続けて自炊した日数 */
export function bestStreak(dates: DateString[]): number {
  const days = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && diffDays(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** 使い切り率に合わせた、ひとことの声かけ */
export function cheer(s: MonthStats): string {
  if (s.rate === null) return "食材を使い切ったり捨てたりすると、ここに使い切り率が出ます。";
  if (s.rate >= 90) return "すばらしい！ほとんど無駄なく使い切れています。";
  if (s.rate >= 70) return "いい調子です。あと少しで9割を超えます。";
  return "「早めに使う」の食材から献立を作ると、使い切り率が上がります。";
}
