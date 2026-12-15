"use client";
// ============================================================
// 「買い物」画面です（流れの ③）。
// 献立から入れた「買い足す食材」の一覧です。
// 買った物の行をタップしてチェックし、画面の下の「冷蔵庫に入れる」を押すと、冷蔵庫に入ります（買った日は今日）。
// 入れた物は量を確かめて直せます。そのあと「作る」（④）へ進みます。
// 小さなチェック箱ではなく、行全体を大きなボタンにして、指で押しやすくしています。
// ・お店で探しやすいよう、野菜・肉魚…の売り場ごとにまとめます
// ・量は「買う量」（0.8本 → 1本、よく買う量）で表示し、レシピで使う量は小さく添えます
// ・冷蔵庫にまだある物は「冷蔵庫にあと◯」と出して、買いすぎを防ぎます
// ・よく買う物をすぐ足せるボタンがあります
// ============================================================

import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { FlowSteps, NextBar, type NextAction } from "@/components/Flow";
import { cookHref, findPlanRecipe, withFlow } from "@/lib/flow";
import { fmtAmount } from "@/lib/amount";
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

import { newId } from "@/lib/ids";
import { foodEmoji } from "@/lib/foodEmoji";

export default function ShoppingPage() {
  const { data, update, ready, today, notify } = useStore();
  const [newName, setNewName] = useState("");
  // この画面で冷蔵庫に入れた食材（量を確かめて直せるように）
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [addedNames, setAddedNames] = useState<string[]>([]);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const list = data.shopping;
  const checked = list.filter((s) => s.checked);
  // 何のための買い物か（献立のレシピから来たとき）
  // （作り終えたレシピのための買い物は、もう表示しません）
  const flowRecipe = data.flow?.step === "shop" || data.flow?.step === "cook" ? findPlanRecipe(data.plan, data.flow.recipeId) : null;
  const forRecipe = flowRecipe && !data.plan?.doneRecipeIds.includes(flowRecipe.id) ? flowRecipe : null;

  function toggle(id: string) {
    update((d) => ({ ...d, shopping: d.shopping.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)) }));
  }

  function moveCheckedToStock() {
    const made = data.shopping
      .filter((x) => x.checked)
      .map((s) => {
        const a = amountToBuy(s.name, s.amount, s.unit);
        return createItem({ name: s.name, amount: a.amount, unit: a.unit, purchasedOn: today });
      });
    update((d) => {
      let next = d;
      for (const item of made) next = addToStore(next, item);
      next = { ...next, shopping: next.shopping.filter((x) => !x.checked) };
      // 献立のレシピのための買い物なら、次は「④作る」。しおりを進めておきます
      return forRecipe ? withFlow(next, "cook", today, forRecipe) : next;
    });
    // 同じ食材がすでにあって1つにまとめられた場合も、名前で探せるように覚えておきます
    setAddedIds(made.map((m) => m.id));
    setAddedNames(made.map((m) => m.name));
    notify(`🧊 ${made.length} 件を冷蔵庫に入れました。量が違えば下で直せます`);
  }

  /** 入れた食材の量を直します（パックの大きさが違ったときなど） */
  function fixAmount(id: string, text: string) {
    const n = Number(text);
    if (!Number.isFinite(n) || n <= 0) return;
    update((d) => ({ ...d, items: d.items.map((x) => (x.id === id ? { ...x, amount: n } : x)) }));
  }

  function addManual(nameArg?: string) {
    const name = (nameArg ?? newName).trim();
    if (!name) return notify("食材名を入れてください");
    if (data.shopping.some((s) => !s.checked && sameIngredient(s.name, name))) return notify(`「${name}」はもうリストにあります`);
    update((d) => ({ ...d, shopping: [...d.shopping, { id: newId(), name, amount: null, unit: "", forRecipe: "", checked: false }] }));
    if (!nameArg) setNewName("");
    else notify(`🛒「${name}」をリストに入れました`);
  }

  // よく買う物のうち、リストにも冷蔵庫にも無い物（すぐ足せるボタン用）
  const usual = quickCandidates(data.buyStats, 30)
    .filter((c) => !data.shopping.some((s) => !s.checked && sameIngredient(s.name, c.name)))
    .filter((c) => !data.items.some((x) => x.amount > 0 && sameIngredient(x.name, c.name)))
    .slice(0, 8);

  // この画面で入れた食材（同じ物とまとめられたときは、名前で探します）
  const added = data.items.filter((x) => addedIds.includes(x.id) || (addedNames.includes(x.name) && x.purchasedOn === today));
  const unchecked = list.filter((s) => !s.checked);

  // 画面の下の「次へ」：チェックした物があれば冷蔵庫へ。入れ終わったら作る（または決める）へ
  const nextActions: NextAction[] =
    checked.length > 0
      ? [{ label: `🧊 買った物（${checked.length}件）を冷蔵庫に入れる`, onClick: moveCheckedToStock }]
      : forRecipe && (added.length > 0 || unchecked.length === 0)
        ? [{ label: `🍳「${forRecipe.name}」を作る`, href: cookHref(forRecipe.id) }]
        : unchecked.length > 0
          ? [{ label: "買った物をタップしてチェック", disabled: true }]
          : [{ label: "🍳 ごはんを決める", href: "/suggest" }];

  return (
    <>
      <FlowSteps current={added.length > 0 && checked.length === 0 ? "cook" : "shop"} />
      <PageHeader icon="🛒" title="買い物リスト" sub="お店で、買った物をタップしてチェック → まとめて冷蔵庫へ入れます" />
      {forRecipe && <p className="notice info small">🍳「{forRecipe.name}」のための買い物です。</p>}

      {added.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>🧊 冷蔵庫に入れた物（量が違えば直してください）</h3>
          {added.map((x) => (
            <div key={x.id} className="grid2" style={{ gridTemplateColumns: "1fr auto", alignItems: "center", marginBottom: 6 }}>
              <span>
                {foodEmoji(x.name)} {x.name}
              </span>
              <label className="sr-only" htmlFor={`amt-${x.id}`}>
                {x.name}の量（{x.unit}）
              </label>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input id={`amt-${x.id}`} inputMode="decimal" style={{ width: 80 }} defaultValue={String(x.amount)} onChange={(e) => fixAmount(x.id, e.target.value)} />
                <span className="small" style={{ whiteSpace: "nowrap" }}>{x.unit}</span>
              </span>
            </div>
          ))}
          <p className="small muted" style={{ marginBottom: 0 }}>
            いま：{added.map((x) => `${x.name} ${fmtAmount(x.amount, x.unit)}`).join("・")}
          </p>
        </div>
      )}

      {list.length === 0 ? (
        added.length > 0 ? (
          <p className="notice info small">✅ リストの物は、全部冷蔵庫に入れました。</p>
        ) : (
          <div className="card">
            <p>買い物リストは空です。</p>
            <p className="small muted">「ごはんを決める」で献立を決めると、足りない食材をここに入れられます。</p>
          </div>
        )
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
      <NextBar actions={nextActions} />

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
