"use client";
// ============================================================
// 「追加」画面です。
// ・よく買う食材：ボタンを1回タップするだけで追加（量は前回と同じ・買った日は今日）
// ・細かく入力：食材名・量・個数・買った日・メモを入れて追加
// ・レシート読み取り：Claudeアプリでレシートを読み取って、まとめて追加
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { PageHeader } from "@/components/PageHeader";
import { ItemForm } from "@/components/ItemForm";
import { createItem } from "@/lib/inventory";
import { quickCandidates } from "@/lib/quickAdd";
import { addToStore } from "@/lib/actions";
import type { AppData, Ingredient } from "@/lib/types";

export default function AddPage() {
  const { data, update, ready, today, notify } = useStore();
  // フォームを空に戻すため、追加のたびに番号を変えて作り直します
  const [formKey, setFormKey] = useState(0);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const candidates = quickCandidates(data.buyStats);

  /** 追加して、「取り消す」で追加前の状態に戻せるようにします */
  function add(item: Ingredient) {
    let before: AppData | null = null;
    update((d) => {
      before = d;
      return addToStore(d, item);
    });
    notify(`「${item.name}」${item.amount}${item.unit} を追加しました`, () => {
      if (before) {
        const snapshot = before;
        update(() => snapshot);
      }
    });
  }

  return (
    <>
      <PageHeader icon="➕" title="食材を追加" sub="よく買う物はタップ1回。レシートからまとめて追加もできます" />

      <h2>よく買う食材（タップで追加）</h2>
      <p className="muted small">買った日は今日、量は前回と同じで入ります。違うときはあとで冷蔵庫の画面から直せます。</p>
      <div className="chips">
        {candidates.map((c) => (
          <button
            key={c.name}
            className="chip"
            onClick={() => add(createItem({ name: c.name, amount: c.amount, unit: c.unit, purchasedOn: today }))}
          >
            {c.name}
            <span className="muted small">
              {c.amount}
              {c.unit}
            </span>
          </button>
        ))}
      </div>

      <h2>レシートからまとめて追加</h2>
      <div className="card">
        <p className="small">Claudeアプリにレシートの写真を送って読み取ってもらい、結果を貼り付けて登録します。</p>
        <Link className="btn secondary full" href="/receipt">
          🧾 レシート読み取りへ
        </Link>
      </div>

      <h2>細かく入力して追加</h2>
      <div className="card">
        <ItemForm
          key={formKey}
          today={today}
          submitLabel="追加する"
          onSubmit={(v) => {
            const item: Ingredient = {
              ...createItem({ name: v.name, amount: v.amount, unit: v.unit, count: v.count, purchasedOn: v.purchasedOn, memo: v.memo }),
              baseDays: v.baseDays,
              baseDaysSource: v.baseDaysSource,
              expiryManual: v.expiryManual,
            };
            add(item);
            setFormKey((k) => k + 1);
          }}
        />
      </div>
    </>
  );
}
