"use client";
// ============================================================
// 「メモの反映をClaudeに相談」画面です。
// 「冷凍した」などのよくあるメモはアプリのルールで自動反映しますが、
// 「ベランダに置いた」のようにルールにないメモは、Claudeに相談して日持ちを決めます。
// ============================================================

import Link from "next/link";
import { useStore } from "@/components/StoreProvider";
import { ClaudeBridge } from "@/components/ClaudeBridge";
import { Disclaimer } from "@/components/Disclaimer";
import { PageHeader } from "@/components/PageHeader";
import { computeExpiry } from "@/lib/shelfLife";
import { buildMemoPrompt } from "@/lib/prompts";
import { parseMemoResponse } from "@/lib/memoParse";

export default function MemoAdvicePage() {
  const { data, update, ready, today, notify } = useStore();
  if (!ready) return <p className="muted">読み込み中…</p>;

  const targets = data.items.filter((x) => computeExpiry(x).needsAdvice);

  return (
    <>
      <PageHeader icon="📝" title="メモの反映を相談" sub="自動で判断できないメモを、Claudeに相談して期限に反映します" />
      <Disclaimer />
      {targets.length === 0 ? (
        <div className="card">
          <p>相談が必要なメモはありません。</p>
          <Link className="btn secondary" href="/">
            冷蔵庫に戻る
          </Link>
        </div>
      ) : (
        <>
          <div className="card">
            <p className="small">次のメモは、アプリのルールでは判断できませんでした。</p>
            <ul className="small">
              {targets.map((x) => (
                <li key={x.id}>
                  {x.name}：「{x.memo}」
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <ClaudeBridge
          nextBar
              getPrompt={() => buildMemoPrompt(targets, today)}
              onPaste={(text) => {
                const r = parseMemoResponse(text, targets);
                if (!r.ok) return { ok: false, error: r.error, hint: r.hint };
                update((d) => ({
                  ...d,
                  items: d.items.map((x) => (r.value[x.id] ? { ...x, memoAdvice: r.value[x.id] } : x)),
                }));
                const n = Object.keys(r.value).length;
                notify(`${n} 件のメモを期限に反映しました${r.warnings.length ? `（${r.warnings.length} 件は読み取れませんでした）` : ""}`);
                return { ok: true };
              }}
            />
          </div>
        </>
      )}
    </>
  );
}
