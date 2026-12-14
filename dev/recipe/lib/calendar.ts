// ============================================================
// 期限の目安を、iPhone などの「カレンダー」に入れるためのファイル（.ics）を作ります。
//
// 人気の冷蔵庫アプリには「期限が近づくと通知」がありますが、
// Webアプリで通知を送るには、通知用のサーバーなどが必要になります。
// その代わりに、カレンダーの予定として入れておけば、
// カレンダーアプリが前日の朝に知らせてくれます（追加料金なし・外部に送らない）。
//
// .ics は「カレンダーの予定を書いた共通の形式」のテキストファイルです。
// ============================================================

import { addDays } from "./dates";
import { prioritize } from "./priority";
import type { DateString, Ingredient } from "./types";

const ymd = (d: DateString) => d.replace(/-/g, "");

/** .ics の決まりで、カンマ・セミコロンなどの前に \ を付けます */
function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
}

/**
 * 今日以降に期限の目安が来る食材を、日付ごとに1件の予定にまとめます。
 * 予定は「終日」で、前日の朝9時に知らせます。
 * days 日先までの物だけを入れます（先の予定を入れすぎないため）。
 */
export function buildExpiryCalendar(items: Ingredient[], today: DateString, days = 14, stamp = "20260101T000000Z"): { text: string; count: number } {
  const byDate = new Map<DateString, string[]>();
  for (const p of prioritize(items.filter((x) => x.amount > 0), today)) {
    if (p.daysLeft < 0 || p.daysLeft > days) continue;
    const list = byDate.get(p.expiry.date) ?? [];
    if (!list.includes(p.item.name)) list.push(p.item.name);
    byDate.set(p.expiry.date, list);
  }
  const events = [...byDate.entries()].map(([date, names]) =>
    [
      "BEGIN:VEVENT",
      `UID:meguru-${ymd(date)}@meguru-gohan`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(date, 1))}`,
      `SUMMARY:${esc(`🧊 ${names.join("・")}の期限の目安`)}`,
      `DESCRIPTION:${esc("めぐるごはん：この日までに使い切る目安です。食べる前に実物を確かめてください。")}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(`${names.join("・")}を使い切ろう`)}`,
      // 終日の予定の始まり（0時）から15時間前 ＝ 前日の朝9時
      "TRIGGER:-PT15H",
      "END:VALARM",
      "END:VEVENT",
    ].join("\r\n"),
  );
  const text = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//meguru-gohan//JA", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR", ""].join("\r\n");
  return { text, count: events.length };
}
