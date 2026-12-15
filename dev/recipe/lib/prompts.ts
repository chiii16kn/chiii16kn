// ============================================================
// Claude アプリに貼り付ける「依頼文」を作るファイルです。
//
// 依頼文には次のことを書きます。
//   ・在庫（使う順・期限の目安・メモ）、苦手な食材、最近食べた物
//   ・アプリが読み取れる決まった形式（JSON）で返してほしいこと
// 形式を細かく指定するのは、返答をアプリが自動で読み取るためです。
// たとえるなら、記入欄の決まった「申込用紙」を渡して書いてもらうイメージです。
// ============================================================

import { activeServings } from "./servings";
import { diffDays, formatShort } from "./dates";
import { recentMeals, notRecentlyEaten } from "./history";
import { prioritize, urgencyLabel } from "./priority";
import { isLeftoverDish } from "./inventory";
import type { AppData, DateString, Ingredient } from "./types";

export interface RecipeRequestOptions {
  days: number;
  perDay: number;
  allowShopping: boolean;
  /** 自由に書ける追加の希望（例：「電子レンジだけで」） */
  extra: string;
}

export function buildRecipePrompt(data: AppData, today: DateString, opts: RecipeRequestOptions): string {
  const stock = prioritize(data.items.filter((x) => x.amount > 0), today);
  const stockLines = stock.length
    ? stock
        .map((p) => {
          const memo = p.item.memo ? `、メモ：${p.item.memo}` : "";
          return `- ${p.item.name} ${p.item.amount}${p.item.unit}（期限の目安 ${formatShort(p.expiry.date)}・${urgencyLabel(p.daysLeft)}、買って${p.daysSincePurchase}日${memo}）`;
        })
        .join("\n")
    : "- （在庫なし。買い足す前提で考えてください）";

  const recent = recentMeals(data.history, today, 7);
  const recentLine = recent.length
    ? recent.map((m) => `${m.recipeName}（${diffDays(m.date, today)}日前）`).join("、")
    : "記録なし";
  const fresh = notRecentlyEaten(data, today).filter((n) => !stock.some((p) => p.item.name === n));
  // 早めに使う食材（今日〜あと2日）は「必ず使う」、目安を過ぎた物は「使わない」とはっきり書きます
  // 「小松菜（1日目＝12/15まで）」のように、何日目までに使うかも書きます（後ろの日に回されないように）
  const mustUse = [
    ...new Set(
      stock
        .filter((p) => p.daysLeft >= 0 && p.daysLeft <= 2 && !isLeftoverDish(p.item))
        .map((p) => `${p.item.name}（${p.daysLeft + 1}日目＝${formatShort(p.expiry.date)}までに）`),
    ),
  ];
  const leftovers = stock.filter((p) => isLeftoverDish(p.item)).map((p) => p.item.name);
  const expired = [...new Set(stock.filter((p) => p.daysLeft < 0).map((p) => p.item.name))];
  const allergies = data.settings.allergies;
  const dislikes = data.settings.dislikes;

  return `あなたは一人暮らしの大学生の料理を手伝うアシスタントです。
冷蔵庫の食材を、期限の目安が近い物から無駄なく使い切れる献立を考えてください。

## 条件
- 今日は ${today}（${formatShort(today)}）です。今日から${opts.days}日分の献立を、1日${opts.perDay}品まで考えてください。量は${activeServings(data.settings)}人分です。
- 期限の目安が近い食材を、なるべく早い日に使ってください。在庫の食材は、期限の目安の日より後の日には使わないでください（後の日に使うなら新しく買う前提で shopping に書いてください）。
${mustUse.length ? `- 【必ず使う：期限が近い】${mustUse.join("、")}（どれも、かっこの日までの日に使ってください。期限が今日の物は1日目に）\n` : ""}${expired.length ? `- 【使わない：目安を過ぎている】${expired.join("、")}（本人が状態を確かめるまで、献立に入れないでください）\n` : ""}${leftovers.length ? `- 【作り置きがあります】${leftovers.join("、")}（そのまま1食分になります。早めの日の1品として数え、その日は品数を減らしてください。材料には使いません）\n` : ""}- 1日目で余った食材を後の日のレシピで使い切るなど、数日の流れでつなげてください。
- 買い足し：${opts.allowShopping ? "OK です。必要な食材と量を shopping に書いてください。" : "しません。在庫と基本の調味料だけで作れるレシピにしてください。"}
${allergies.length ? `- 【アレルギー：絶対に使わない】${allergies.join("、")}（これらを含む加工品・調味料も避けてください）\n` : ""}${dislikes.length ? `- 【苦手：使わない】${dislikes.join("、")}\n` : ""}- 最近作った料理（なるべく重ならないように）：${recentLine}
${fresh.length ? `- 最近食べていない食材（1品くらい取り入れられたら）：${fresh.slice(0, 8).join("、")}\n` : ""}- しょうゆ・塩・砂糖・油などの基本の調味料は家にある前提です。調味料は amount を null にし、unit に「大さじ1」「少々」のように書いてください。
- 食材の amount は数（例：0.5）にし、unit は下の在庫の単位に合わせてください（在庫にない食材は一般的な単位で）。
- 調理時間の目安（分）を minutes に入れてください。
- 期限はアプリが計算した目安です。食材が安全かどうか・食べられるかの判断は書かないでください（実物は利用者が確かめます）。
${opts.extra.trim() ? `- その他の希望：${opts.extra.trim()}\n` : ""}
## 在庫（使う順）
${stockLines}

## 返答の形式（重要）
アプリが自動で読み取るため、次の形のJSONだけを、\`\`\`json と \`\`\` で囲んだ1つのコードブロックで返してください。前後の説明は不要です。
\`\`\`json
{
  "days": [
    {
      "day": 1,
      "recipes": [
        {
          "name": "料理名",
          "minutes": 15,
          "ingredients": [
            { "name": "玉ねぎ", "amount": 1, "unit": "個" },
            { "name": "しょうゆ", "amount": null, "unit": "大さじ1" }
          ],
          "steps": ["手順1", "手順2"],
          "why": "このレシピを選んだ理由（どの食材を使い切るか）"
        }
      ]
    }
  ],
  "shopping": [
    { "name": "豚こま肉", "amount": 200, "unit": "g", "for": "使う料理名" }
  ],
  "comment": "献立全体のひとこと"
}
\`\`\``;
}

// ------------------------------------------------------------
// メモの反映の相談（ルールで判断できないメモ用）
// ------------------------------------------------------------

export function buildMemoPrompt(items: Ingredient[], today: DateString): string {
  const lines = items
    .map((x) => `- id: ${x.id} ／ ${x.name}（買った日 ${x.purchasedOn}、メモを書いた日 ${x.memoOn}、メモ：「${x.memo}」、冷蔵での目安 ${x.baseDays}日）`)
    .join("\n");
  return `食材の保存についてのメモから、日持ちの目安を考えてください。今日は ${today} です。

## 食材
${lines}

## お願い
- メモの状態をふまえて、何日以内に使うのがよいかの「最短の目安」を答えてください。迷ったら短めにしてください。
- 日数を「買った日」から数えるなら from を "purchase"、「メモを書いた日」から数えるなら "memo" にしてください。
- 実物を見ていないので、安全だと断定する書き方はしないでください。
- reason には、利用者に見せる短い理由を日本語で書いてください。

## 返答の形式（重要）
アプリが自動で読み取るため、次の形のJSONだけを \`\`\`json と \`\`\` で囲んで返してください。
\`\`\`json
{ "items": [ { "id": "上の id", "days": 2, "from": "memo", "reason": "短い理由" } ] }
\`\`\``;
}
