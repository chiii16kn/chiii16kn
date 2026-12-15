"use client";
// ============================================================
// 「レシート読み取り」画面です。
//   1. 依頼文をコピーして Claude アプリを開き、レシートの写真を添付して送る
//   2. 返答を貼り付けると、読み取った食材の一覧が出る
//   3. 自信のない行（黄色）だけ確認し、必要なら一覧で直して登録する
// ============================================================

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/components/StoreProvider";
import { PageHeader } from "@/components/PageHeader";
import { FlowSteps, NextBar, revealAlert } from "@/components/Flow";
import { ClaudeBridge } from "@/components/ClaudeBridge";
import { buildReceiptPrompt, parseReceiptResponse, rowToItemInput, type ReceiptRow } from "@/lib/receipt";
import { createItem } from "@/lib/inventory";
import { addToStore } from "@/lib/actions";
import { isDateString } from "@/lib/dates";

export default function ReceiptPage() {
  const { update, ready, today, notify } = useStore();
  const router = useRouter();
  const [rows, setRows] = useState<ReceiptRow[] | null>(null);
  const [date, setDate] = useState(today);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const setRow = (key: string, patch: Partial<ReceiptRow>) =>
    setRows((rs) => rs && rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function register() {
    if (!rows) return;
    // 下のボタンで登録するので、エラーの文は画面の見える所まで動かして見せます
    const fail = (msg: string) => {
      setError(msg);
      revealAlert();
    };
    if (!isDateString(date)) return fail("買った日を入れてください");
    const chosen = rows.filter((r) => r.include);
    if (chosen.length === 0) return fail("登録する食材にチェックを付けてください");
    const bad = chosen.find((r) => rowToItemInput(r) === null);
    if (bad) return fail(`「${bad.name || bad.raw || "名前なし"}」の食材名と量を入れるか、チェックを外してください`);
    setError(null);
    update((d) => {
      let next = d;
      for (const r of chosen) {
        const input = rowToItemInput(r)!;
        next = addToStore(next, createItem({ ...input, purchasedOn: date }));
      }
      return next;
    });
    notify(`🧾 ${chosen.length} 件を冷蔵庫に入れました`);
    // 流れの続き：入れ終わったら「食材を入れる」画面へ戻り、そこから「ごはんを決める」へ進めます
    router.push("/add");
  }

  // ---------- 読み取り後：確認と修正 ----------
  if (rows) {
    // 自信のない行を上にまとめて表示します
    const low = rows.filter((r) => r.low);
    const high = rows.filter((r) => !r.low);
    return (
      <>
        <FlowSteps current="add" />
        <PageHeader icon="🧾" title="読み取り結果の確認" sub="黄色の行だけ確かめて、登録してください" />
        {warnings.map((w, i) => (
          <p key={i} className="notice small">
            {w}
          </p>
        ))}
        <div className="field">
          <label htmlFor="r-date">買った日</label>
          <input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        {low.length > 0 && (
          <>
            <h2>確認してください（{low.length}件）</h2>
            <p className="muted small">Claudeが読み取りに自信のなかった行です。合っていればそのまま、違えば直してください。</p>
            {low.map((r) => (
              <RowEditor key={r.key} row={r} onChange={(p) => setRow(r.key, p)} />
            ))}
          </>
        )}
        <h2>読み取れた食材（{high.length}件）</h2>
        {high.length === 0 && <p className="muted small">ありません</p>}
        {high.map((r) => (
          <RowEditor key={r.key} row={r} onChange={(p) => setRow(r.key, p)} />
        ))}

        {error && (
          <p className="error-text" role="alert" data-alert>
            {error}
          </p>
        )}
        <button className="secondary full" style={{ marginTop: 12 }} onClick={() => setRows(null)}>
          やり直す
        </button>
        <NextBar actions={[{ label: "✅ チェックした食材を冷蔵庫に入れる", onClick: register }]} />
      </>
    );
  }

  // ---------- 読み取り前：Claude とのやり取り ----------
  return (
    <>
      <FlowSteps current="add" />
      <PageHeader icon="🧾" title="レシート読み取り" sub="Claudeアプリで写真を読み取って、結果を貼り付けます（追加料金なし）" />
      <div className="card">
        <ClaudeBridge
          nextBar
          getPrompt={() => buildReceiptPrompt(today)}
          sendStep={
            <>
              <strong>レシートの写真を添付して送信します</strong>
              <p className="small muted">
                Claudeの入力欄に依頼文を貼り付け、「＋」（または📎）ボタンから写真を選ぶか撮影して、送信します。
              </p>
            </>
          }
          onPaste={(text) => {
            const r = parseReceiptResponse(text);
            if (!r.ok) return { ok: false, error: r.error, hint: r.hint };
            setRows(r.value.rows);
            setDate(r.value.date ?? today);
            setWarnings(r.warnings);
            window.scrollTo({ top: 0 });
            return { ok: true };
          }}
        />
      </div>
    </>
  );
}

/** 読み取った1行の編集欄 */
function RowEditor({ row, onChange }: { row: ReceiptRow; onChange: (p: Partial<ReceiptRow>) => void }) {
  // 「0.」のような入力途中の文字が消えないよう、量は文字のまま持っておきます
  const [amountText, setAmountText] = useState(row.amount === null ? "" : String(row.amount));
  return (
    <div className={`card ${row.low ? "row-low" : ""}`} style={row.include ? undefined : { opacity: 0.55 }}>
      <label className="check">
        <input type="checkbox" checked={row.include} onChange={(e) => onChange({ include: e.target.checked })} />
        <span>登録する</span>
        {row.raw && <span className="muted small">レシート：{row.raw}</span>}
      </label>
      {row.low && row.question && <p className="small lack">❓ {row.question}</p>}
      {row.include && (
        <div className="grid3" style={{ marginTop: 6 }}>
          <input aria-label="食材名" value={row.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="食材名" />
          <input
            aria-label="量"
            inputMode="decimal"
            value={amountText}
            onChange={(e) => {
              const v = e.target.value;
              setAmountText(v);
              const n = Number(v);
              onChange({ amount: v.trim() === "" || !Number.isFinite(n) ? null : n });
            }}
            placeholder="量"
          />
          <input aria-label="単位" value={row.unit} onChange={(e) => onChange({ unit: e.target.value })} placeholder="単位" />
        </div>
      )}
      {row.include && row.count > 1 && <p className="small muted">×{row.count}（量は個数分をかけて登録します）</p>}
    </div>
  );
}
