"use client";
// ============================================================
// 「買い物」画面です。
// 提案から入れた「買い足す食材」の一覧です。
// 買った物の行をタップしてチェックし、「冷蔵庫に入れる」を押すと、冷蔵庫に入ります（買った日は今日）。
// 小さなチェック箱ではなく、行全体を大きなボタンにして、指で押しやすくしています。
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { PageHeader } from "@/components/PageHeader";
import { createItem } from "@/lib/inventory";
import { addToStore } from "@/lib/actions";
import { amountToBuy } from "@/lib/planUtils";
import { newId } from "@/lib/ids";
import { foodEmoji } from "@/lib/foodEmoji";

export default function ShoppingPage() {
  const { data, update, ready, today, notify } = useStore();
  const [newName, setNewName] = useState("");

  if (!ready) return <p className="muted">読み込み中…</p>;

  const list = data.shopping;
  const checked = list.filter((s) => s.checked);

  function toggle(id: string) {
    update((d) => ({ ...d, shopping: d.shopping.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)) }));
  }

  function moveCheckedToStock() {
    update((d) => {
      let next = d;
      for (const s of d.shopping.filter((x) => x.checked)) {
        const a = amountToBuy(s.name, s.amount, s.unit);
        next = addToStore(next, createItem({ name: s.name, amount: a.amount, unit: a.unit, purchasedOn: today }));
      }
      return { ...next, shopping: next.shopping.filter((x) => !x.checked) };
    });
    notify(`🧊 ${checked.length} 件を冷蔵庫に入れました。量が違えば冷蔵庫の画面で直せます`);
  }

  function addManual() {
    const name = newName.trim();
    if (!name) return notify("食材名を入れてください");
    update((d) => ({ ...d, shopping: [...d.shopping, { id: newId(), name, amount: null, unit: "", forRecipe: "", checked: false }] }));
    setNewName("");
  }

  return (
    <>
      <PageHeader icon="🛒" title="買い物リスト" sub="買った物にチェックして、まとめて冷蔵庫へ入れます" />
      {list.length === 0 ? (
        <div className="card">
          <p>買い物リストは空です。</p>
          <p className="small muted">「献立」画面で、足りない食材をここに入れられます。</p>
          <Link className="btn secondary" href="/suggest">
            🍳 献立を見る
          </Link>
        </div>
      ) : (
        <>
          {list.map((s) => (
            <button
              key={s.id}
              type="button"
              className={s.checked ? "shop-row on" : "shop-row"}
              aria-pressed={s.checked}
              onClick={() => toggle(s.id)}
            >
              <span className="shop-emoji" aria-hidden>
                {foodEmoji(s.name)}
              </span>
              <span className="shop-text">
                <span className="shop-name">
                  {s.name} {s.amount !== null ? `${s.amount}${s.unit}` : s.unit}
                </span>
                {s.forRecipe && <span className="shop-for">{s.forRecipe} に使う</span>}
              </span>
              <span className="shop-mark" aria-hidden>
                {s.checked ? "✓" : ""}
              </span>
            </button>
          ))}
          <div className="btn-row">
            <button disabled={checked.length === 0} onClick={moveCheckedToStock}>
              {checked.length === 0 ? "買った物をタップしてね" : `🧊 ${checked.length} 件を冷蔵庫に入れる`}
            </button>
          </div>
          <div className="btn-row">
            <button
              className="danger small-btn"
              onClick={() => {
                const before = data.shopping;
                update((d) => ({ ...d, shopping: [] }));
                notify("買い物リストを空にしました", () => update((d) => ({ ...d, shopping: before })));
              }}
            >
              リストを空にする
            </button>
          </div>
        </>
      )}

      <h2>ほかに買う物</h2>
      <form
        className="grid2"
        style={{ gridTemplateColumns: "1fr auto" }}
        onSubmit={(e) => {
          e.preventDefault();
          addManual();
        }}
      >
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例：牛乳" aria-label="買う物" />
        <button type="submit">追加</button>
      </form>
    </>
  );
}
