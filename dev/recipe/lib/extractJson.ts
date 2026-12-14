// ============================================================
// Claude の返答から JSON（決まった形式のデータ）の部分だけを取り出します。
//
// 返答には「はい、こちらが献立です！」のような前置きや、
// ```json ～ ``` という囲み（コードブロック）が付くことがあります。
// たとえるなら、手紙の封筒や挨拶文を外して、中の「表」だけを取り出す作業です。
//
// 取り出し方：
//   1. ```json ～ ``` の囲みがあれば、その中身を試す
//   2. なければ「{」から、対応する「}」までを探して試す
//   3. よくある崩れ（最後の余計なカンマ、全角の“ ”）は直してから再挑戦する
// ============================================================

export type ExtractResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: "empty" | "notfound" | "truncated" | "invalid"; message: string; hint: string };

const HINT_COPY = "Claudeアプリでは、返答の下にある「コピー」ボタンを使うと、返答全体を確実にコピーできます。";

export function extractJson(text: string): ExtractResult {
  if (!text || !text.trim()) {
    return { ok: false, reason: "empty", message: "貼り付け欄が空です。", hint: "Claudeの返答をコピーしてから貼り付けてください。" };
  }

  const candidates: string[] = [];
  // 1. コードブロックの中身
  for (const m of text.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) candidates.push(m[1]);
  // 2. { から対応する } まで
  const { blocks, truncated } = findBraceBlocks(text);
  candidates.push(...blocks);

  for (const c of candidates) {
    const v = tryParse(c);
    if (v !== undefined && typeof v === "object" && v !== null) return { ok: true, value: v };
  }

  if (!text.includes("{")) {
    return {
      ok: false,
      reason: "notfound",
      message: "返答の中に、アプリが読み取れる形式（JSON）が見つかりませんでした。",
      hint: `Claudeに「指定のJSON形式だけで、もう一度出力してください」と送ってみてください。${HINT_COPY}`,
    };
  }
  if (truncated) {
    return {
      ok: false,
      reason: "truncated",
      message: "返答が途中で切れているようです（「{」に対応する「}」がありません）。",
      hint: `返答の最後までコピーできているか確認してください。Claudeの返答自体が途中で止まっていたら「続きを出力してください」と送ってください。${HINT_COPY}`,
    };
  }
  return {
    ok: false,
    reason: "invalid",
    message: "JSONの形が崩れていて読み取れませんでした。",
    hint: `Claudeに「JSONの形式が崩れていました。指定の形式で出力し直してください」と送ってみてください。${HINT_COPY}`,
  };
}

/** JSON として読めれば値を、読めなければ undefined を返します */
function tryParse(s: string): unknown {
  const attempts = [s, repair(s)];
  for (const a of attempts) {
    try {
      return JSON.parse(a);
    } catch {
      /* 次の方法を試します */
    }
  }
  return undefined;
}

/** よくある崩れを直します */
function repair(s: string): string {
  return s
    .trim()
    .replace(/[“”＂]/g, '"') // 全角・飾りの引用符
    .replace(/,\s*([}\]])/g, "$1"); // 最後の要素の後ろの余計なカンマ
}

/**
 * 文字列の中から、{ と } の対応が取れている部分をすべて探します。
 * 文字列（"..."）の中の { } は数えないように気をつけます。
 */
export function findBraceBlocks(text: string): { blocks: string[]; truncated: boolean } {
  const blocks: string[] = [];
  let truncated = false;
  let i = 0;
  while (i < text.length) {
    const start = text.indexOf("{", i);
    if (start < 0) break;
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let j = start; j < text.length; j++) {
      const ch = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) {
      truncated = true;
      break;
    }
    blocks.push(text.slice(start, end + 1));
    i = end + 1;
  }
  // 大きいブロックほど目的のデータである可能性が高いので、長い順に並べます
  blocks.sort((a, b) => b.length - a.length);
  return { blocks, truncated };
}
