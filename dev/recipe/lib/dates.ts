// ============================================================
// 日付の計算をまとめたファイルです。
// 日付は "2026-12-14" という文字列で扱います。
// JavaScript の Date は時刻と時差（タイムゾーン）を持つため、
// そのまま使うと「日本時間の深夜0時台に日付が1日ずれる」ことがあります。
// そこで、計算するときだけ「世界標準時(UTC)の正午」として扱い、ずれを防いでいます。
// ============================================================

import type { DateString } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-14" の形になっているか */
export function isDateString(s: unknown): s is DateString {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = toUtcNoon(s);
  // 2月30日のような存在しない日付をはじきます
  return !Number.isNaN(d.getTime()) && fromUtc(d) === s;
}

function toUtcNoon(s: DateString): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

function fromUtc(d: Date): DateString {
  return d.toISOString().slice(0, 10);
}

/** 端末の時計で「今日」を返します（日本で使えば日本の今日） */
export function todayString(now: Date = new Date()): DateString {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 日付に日数を足します（マイナスなら引きます） */
export function addDays(s: DateString, days: number): DateString {
  return fromUtc(new Date(toUtcNoon(s).getTime() + Math.round(days) * DAY_MS));
}

/** b - a が何日か（a=今日, b=期限 なら「あと何日」） */
export function diffDays(a: DateString, b: DateString): number {
  return Math.round((toUtcNoon(b).getTime() - toUtcNoon(a).getTime()) / DAY_MS);
}

/** 画面表示用：12/14(日) */
export function formatShort(s: DateString): string {
  const d = toUtcNoon(s);
  const week = "日月火水木金土"[d.getUTCDay()];
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${week})`;
}

/** 2つの日付の早いほう */
export function minDate(a: DateString, b: DateString): DateString {
  return a <= b ? a : b; // "YYYY-MM-DD" は文字列の大小がそのまま日付の前後になります
}
