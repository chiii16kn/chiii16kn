"use client";
// ============================================================
// 「冷蔵庫」画面（トップ）です。
// 在庫を「使う順」（期限の目安が近い順）に並べて表示します。
// 各食材から「使った分を減らす」「編集」ができます。
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { Disclaimer } from "@/components/Disclaimer";
import { Sheet } from "@/components/Sheet";
import { ItemForm } from "@/components/ItemForm";
import { prioritize, urgencyLabel, urgencyOf, type PrioritizedItem } from "@/lib/priority";
import { removeItem, roundAmount, subtract, updateItem } from "@/lib/inventory";
import { formatShort } from "@/lib/dates";
import type { Ingredient } from "@/lib/types";

export default function FridgePage() {
  const { data, update, ready, today, notify } = useStore();
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [using, setUsing] = useState<Ingredient | null>(null);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const list = prioritize(data.items, today);
  const needAdvice = list.filter((p) => p.expiry.needsAdvice);

  /** 削除して、数秒間は「取り消す」で元に戻せるようにします */
  function remove(item: Ingredient, message: string) {
    update((d) => ({ ...d, items: removeItem(d.items, item.id) }));
    notify(message, () => update((d) => ({ ...d, items: [...d.items, item] })));
  }

  return (
    <>
      <h1>🧊 冷蔵庫</h1>
      <Disclaimer />

      {needAdvice.length > 0 && (
        <div className="notice info">
          メモを自動で判断できない食材が {needAdvice.length} 件あります（今は通常の目安で表示しています）。
          <div className="btn-row">
            <Link className="btn secondary" href="/memo">
              メモの反映をClaudeに相談
            </Link>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <div className="card">
          <p>まだ食材が登録されていません。</p>
          <div className="btn-row">
            <Link className="btn" href="/add">
              ➕ 食材を追加する
            </Link>
            <Link className="btn secondary" href="/suggest">
              🍳 お試しで提案を見る
            </Link>
          </div>
        </div>
      ) : (
        <>
          <p className="muted">使う順（期限の目安が近い順）に並んでいます。全 {list.length} 件</p>
          {list.map((p) => (
            <ItemCard key={p.item.id} p={p} onUse={() => setUsing(p.item)} onEdit={() => setEditing(p.item)} />
          ))}
          <div className="btn-row">
            <Link className="btn" href="/suggest">
              🍳 この食材でレシピを提案
            </Link>
          </div>
        </>
      )}

      {editing && (
        <Sheet title="食材を編集" onClose={() => setEditing(null)}>
          <ItemForm
            initial={editing}
            today={today}
            submitLabel="保存する"
            onSubmit={(v) => {
              update((d) => ({ ...d, items: updateItem(d.items, editing.id, v, today) }));
              setEditing(null);
              notify(`「${v.name}」を保存しました`);
            }}
            onDelete={() => {
              setEditing(null);
              remove(editing, `「${editing.name}」を削除しました`);
            }}
          />
        </Sheet>
      )}

      {using && (
        <UseSheet
          item={using}
          onClose={() => setUsing(null)}
          onUse={(used) => {
            const after = subtract(using, used);
            setUsing(null);
            if (after.amount <= 0) {
              remove(using, `「${using.name}」を使い切りました`);
            } else {
              update((d) => ({ ...d, items: d.items.map((x) => (x.id === using.id ? after : x)) }));
              notify(`「${using.name}」を ${used}${using.unit} 減らしました（残り ${after.amount}${after.unit}）`, () =>
                update((d) => ({ ...d, items: d.items.map((x) => (x.id === using.id ? using : x)) })),
              );
            }
          }}
        />
      )}
    </>
  );
}

/** 食材1つ分のカード */
function ItemCard({ p, onUse, onEdit }: { p: PrioritizedItem; onUse: () => void; onEdit: () => void }) {
  const { item, expiry, daysLeft, daysSincePurchase } = p;
  const level = urgencyOf(daysLeft);
  return (
    <div className={`card item-card ${level}`}>
      <div className="card-row">
        <span className="item-name">{item.name}</span>
        <span className={`badge ${level}`}>{urgencyLabel(daysLeft)}</span>
      </div>
      <div className="card-row">
        <span>
          {item.amount}
          {item.unit}
          {item.count !== null && <span className="muted">（{item.count}個/パック）</span>}
        </span>
        <span className="muted small">
          目安 {formatShort(expiry.date)}・買って{daysSincePurchase}日
        </span>
      </div>
      {item.memo && <p className="small">📝 {item.memo}</p>}
      {level === "over" && (
        <p className="small error-text">目安を過ぎています。食べる前に、見た目・におい・表示をよく確かめてください。</p>
      )}
      <details>
        <summary>期限の理由</summary>
        <p className="small">{expiry.reason}</p>
        {expiry.needsAdvice && <p className="small">（メモ「{item.memo}」は自動で判断できませんでした）</p>}
      </details>
      <div className="btn-row">
        <button className="secondary small-btn" onClick={onUse}>
          使った分を減らす
        </button>
        <button className="ghost small-btn" onClick={onEdit}>
          編集
        </button>
      </div>
    </div>
  );
}

/** 「使った分を減らす」の小窓。よく使う量はボタンで選べます */
function UseSheet({ item, onClose, onUse }: { item: Ingredient; onClose: () => void; onUse: (used: number) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const quick = [
    { label: `1${item.unit}`, v: 1, show: item.amount >= 1 && !["g", "ml"].includes(item.unit) },
    { label: "半分", v: roundAmount(item.amount / 2), show: true },
    { label: "全部", v: item.amount, show: true },
  ].filter((q) => q.show);

  function submit(v: number) {
    if (!Number.isFinite(v) || v <= 0) return setError("0より大きい数を入れてください");
    onUse(Math.min(v, item.amount));
  }

  return (
    <Sheet title={`${item.name}を使った`} onClose={onClose}>
      <p>
        今の量：{item.amount}
        {item.unit}
      </p>
      <div className="chips">
        {quick.map((q) => (
          <button key={q.label} className="chip" onClick={() => submit(q.v)}>
            {q.label}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(value === "" ? NaN : Number(value));
        }}
      >
        <div className="field">
          <label htmlFor="use-amount">使った量（{item.unit}）</label>
          <input id="use-amount" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        {error && <p className="error-text">{error}</p>}
        <button type="submit" className="full">
          減らす
        </button>
      </form>
      <p className="muted small">量が0になったら、在庫から外します（数秒間は取り消せます）。</p>
    </Sheet>
  );
}
