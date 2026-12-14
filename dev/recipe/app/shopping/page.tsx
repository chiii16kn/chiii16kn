"use client";
// ============================================================
// 「買い物」画面です。
// 提案から入れた「買い足す食材」の一覧です。
// 買った物の行をタップしてチェックし、「冷蔵庫に入れる」を押すと、冷蔵庫に入ります（買った日は今日）。
// 小さなチェック箱ではなく、行全体を大きなボタンにして、指で押しやすくしています。
// ・お店で探しやすいよう、野菜・肉魚…の売り場ごとにまとめます
// ・量は「買う量」（0.8本 → 1本、よく買う量）で表示し、レシピで使う量は小さく添えます
// ・冷蔵庫にまだある物は「冷蔵庫にあと◯」と出して、買いすぎを防ぎます
// ・LINE などに送れる（共有）ボタンと、よく買う物をすぐ足せるボタンがあります
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { PageHeader } from "@/components/PageHeader";
import { createItem } from "@/lib/inventory";
import { addToStore } from "@/lib/actions";
import { amountToBuy, stockAmount } from "@/lib/planUtils";
import { findFood } from "@/lib/foodData";
import { quickCandidates } from "@/lib/quickAdd";
import { sameIngredient } from "@/lib/normalize";
import type { ShoppingItem } from "@/lib/types";

/** 売り場の順番（お店をまわる順をイメージ） */
const AISLES = [
  { label: "🥬 野菜・きのこ・果物", cats: ["野菜", "きのこ", "果物"] },
  { label: "🍖 肉・魚", cats: ["肉", "魚"] },
  { label: "🥚 卵・乳製品・豆腐", cats: ["卵・乳", "大豆・加工品"] },
  { label: "🍚 ごはん・パン・麺", cats: ["主食"] },
  { label: "🧂 その他", cats: ["その他"] },
];
const aisleOf = (name: string) => {
  const cat = findFood(name)?.category ?? "その他";
  const i = AISLES.findIndex((a) => a.cats.includes(cat));
  return i < 0 ? AISLES.length - 1 : i;
};

/** 共有・コピー用の文 */
function listText(list: ShoppingItem[]): string {
  const lines = list.filter((s) => !s.checked).map((s) => {
    const a = s.amount !== null ? amountToBuy(s.name, s.amount, s.unit) : null;
    return `・${s.name}${a ? ` ${a.amount}${a.unit}` : ""}`;
  });
  return `🛒 買い物リスト（めぐるごはん）\n${lines.join("\n")}`;
}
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

  function addManual(nameArg?: string) {
    const name = (nameArg ?? newName).trim();
    if (!name) return notify("食材名を入れてください");
    if (data.shopping.some((s) => !s.checked && sameIngredient(s.name, name))) return notify(`「${name}」はもうリストにあります`);
    update((d) => ({ ...d, shopping: [...d.shopping, { id: newId(), name, amount: null, unit: "", forRecipe: "", checked: false }] }));
    if (!nameArg) setNewName("");
    else notify(`🛒「${name}」をリストに入れました`);
  }

  /** LINE などに送ります。共有の機能が無い端末では、コピーします */
  async function share() {
    const text = listText(data.shopping);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      notify("📋 リストをコピーしました。LINEなどに貼り付けて送れます");
    } catch (e) {
      // 共有の画面を閉じただけのときは何もしません
      if (e instanceof Error && e.name === "AbortError") return;
      notify("送れませんでした。もう一度お試しください");
    }
  }

  // よく買う物のうち、リストにも冷蔵庫にも無い物（すぐ足せるボタン用）
  const usual = quickCandidates(data.buyStats, 30)
    .filter((c) => !data.shopping.some((s) => !s.checked && sameIngredient(s.name, c.name)))
    .filter((c) => !data.items.some((x) => x.amount > 0 && sameIngredient(x.name, c.name)))
    .slice(0, 8);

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
          {AISLES.map((aisle, ai) => {
            const rows = list.filter((s) => aisleOf(s.name) === ai);
            if (rows.length === 0) return null;
            return (
              <section key={aisle.label}>
                <h3 className="aisle">{aisle.label}</h3>
                {rows.map((s) => {
                  const buy = s.amount !== null ? amountToBuy(s.name, s.amount, s.unit) : null;
                  const showUse = buy && s.amount !== null && (buy.amount !== s.amount || buy.unit !== s.unit);
                  const inFridge = stockAmount(data.items, s.name, buy?.unit ?? s.unit);
                  const hasAny = data.items.some((x) => x.amount > 0 && sameIngredient(x.name, s.name));
                  return (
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
                          {s.name} {buy ? `${buy.amount}${buy.unit}` : s.unit}
                        </span>
                        {(s.forRecipe || showUse) && (
                          <span className="shop-for">
                            {s.forRecipe && `${s.forRecipe} に使う`}
                            {showUse && `（使うのは${s.amount}${s.unit}）`}
                          </span>
                        )}
                        {hasAny && (
                          <span className="shop-have">
                            🧊 冷蔵庫にまだあります{inFridge.amount > 0 ? `（${inFridge.amount}${buy?.unit ?? s.unit}）` : ""}
                          </span>
                        )}
                      </span>
                      <span className="shop-mark" aria-hidden>
                        {s.checked ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </section>
            );
          })}
          <div className="btn-row">
            <button disabled={checked.length === 0} onClick={moveCheckedToStock}>
              {checked.length === 0 ? "買った物をタップしてね" : `🧊 ${checked.length} 件を冷蔵庫に入れる`}
            </button>
          </div>
          <div className="btn-row">
            <button className="secondary small-btn" onClick={() => void share()}>
              📤 LINEなどに送る
            </button>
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
      {usual.length > 0 && (
        <>
          <p className="small muted" style={{ marginTop: 12 }}>
            よく買う物（冷蔵庫に無い物）をタップで追加：
          </p>
          <div className="chips">
            {usual.map((c) => (
              <button key={c.name} className="chip small-btn" onClick={() => addManual(c.name)}>
                {foodEmoji(c.name)} {c.name}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
