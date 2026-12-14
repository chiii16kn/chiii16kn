"use client";
// ============================================================
// レシピの詳しい画面（小窓）です。「レシピ」画面から開きます。
//   ・材料：そろっている物（緑）／買う物（オレンジ）／調味料（灰色）
//   ・作り方
//   ・大きなボタン：作り方モード／作った！／足りない物を買い物リストへ
//   ・小さなボタン：⭐保存／献立に入れる／ほかのサイトで似たレシピを探す
// ============================================================

import { useState } from "react";
import { Sheet } from "./Sheet";
import { useStore } from "./StoreProvider";
import { CookFlow } from "./CookFlow";
import { CookMode } from "./CookMode";
import { fmtAmount } from "./PlanView";
import { isUntracked, mergeShopping, missingForRecipe } from "@/lib/planUtils";
import { isSaved, toggleSaved } from "@/lib/myRecipes";
import { newId } from "@/lib/ids";
import type { Swap } from "@/lib/recipeMatch";
import type { Plan, Recipe } from "@/lib/types";

export function RecipeSheet({ recipe, swaps, onClose }: { recipe: Recipe; swaps: Swap[]; onClose: () => void }) {
  const { data, update, today, notify } = useStore();
  const [mode, setMode] = useState<"view" | "cookmode" | "cooked">("view");
  const missing = missingForRecipe(recipe, data.items);
  const saved = isSaved(data.saved, recipe);

  if (mode === "cookmode") return <CookMode recipe={recipe} onClose={() => setMode("view")} onDone={() => setMode("cooked")} />;
  if (mode === "cooked") return <CookFlow recipe={recipe} onClose={onClose} />;

  function addMissing() {
    const adds = missing.map((m) => ({ id: newId(), name: m.name, amount: m.amount, unit: m.unit, forRecipe: recipe.name, checked: false }));
    update((d) => ({ ...d, shopping: mergeShopping(d.shopping, adds) }));
    notify(`🛒 買い物リストに ${adds.length} 件入れました`);
  }

  function addToPlan() {
    update((d) => {
      const base: Plan = d.plan ?? { createdOn: today, source: "trial", days: [], shopping: [], comment: "", doneRecipeIds: [] };
      // 最後の日の次の日に入れます（今日の献立がまだ無ければ1日目）
      const day = base.days.length ? Math.max(...base.days.map((x) => x.day)) + 1 : 1;
      const r = { ...recipe, id: `${recipe.id}-d${day}`, why: recipe.why || "レシピ画面から選びました。" };
      return { ...d, plan: { ...base, days: [...base.days, { day, recipes: [r] }] } };
    });
    notify("📅 献立の最後に入れました（「献立」画面で見られます）");
    onClose();
  }

  const q = encodeURIComponent(recipe.name);
  return (
    <Sheet title={recipe.name} onClose={onClose}>
      <div className="chips" style={{ marginBottom: 8 }}>
        {recipe.minutes !== null && <span className="time-pill">⏱ 約{recipe.minutes}分</span>}
        {recipe.kind && <span className="time-pill lav">{recipe.kind}</span>}
        <span className="time-pill mint">👥 {recipe.servings ?? 1}人分</span>
      </div>
      {swaps.length > 0 && (
        <p className="notice info small">🔁 {swaps.map((s) => `${s.from}の代わりに、冷蔵庫の${s.to}を使います`).join("。")}</p>
      )}
      <h3>材料</h3>
      <div className="chips">
        {recipe.ingredients.map((ing, i) => {
          if (isUntracked(ing)) {
            return (
              <span key={i} className="ing seasoning">
                {ing.name} {ing.unit}
              </span>
            );
          }
          const lack = missing.find((m) => m.name === ing.name && m.unit === ing.unit);
          return (
            <span key={i} className={`ing ${lack ? "need" : "have"}`}>
              {lack ? "買う " : "✓ "}
              {ing.name} {fmtAmount(ing.amount, ing.unit)}
            </span>
          );
        })}
      </div>
      <h3>作り方</h3>
      {(recipe.servings ?? 1) > 1 && (
        <p className="small muted" style={{ marginTop: 0 }}>
          材料は{recipe.servings}人分です。作り方の中の水などの量も、人数に合わせて増やしてください。
        </p>
      )}
      <ol className="steps">
        {recipe.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <button className="full" onClick={() => setMode("cookmode")} style={{ marginTop: 8 }}>
        👩‍🍳 作り方モードで作る
      </button>
      <div className="btn-row">
        <button className="peach-btn" onClick={() => setMode("cooked")}>
          🍳 作った！
        </button>
        {missing.length > 0 && (
          <button className="secondary" onClick={addMissing}>
            🛒 足りない物をリストへ
          </button>
        )}
      </div>
      <div className="btn-row">
        <button
          className="secondary small-btn"
          aria-pressed={saved}
          onClick={() => {
            const before = data.saved;
            update((d) => ({ ...d, saved: toggleSaved(d.saved, recipe) }));
            if (saved) notify("レシピ帳から外しました", () => update((d) => ({ ...d, saved: before })));
            else notify("⭐ レシピ帳に保存しました（お試しの献立にも出てきます）");
          }}
        >
          {saved ? "★ 保存済み" : "☆ 保存する"}
        </button>
        <button className="secondary small-btn" onClick={addToPlan}>
          📅 献立に入れる
        </button>
      </div>
      <details style={{ marginTop: 10 }}>
        <summary>ほかのサイトで似たレシピを探す</summary>
        <p className="small muted">別のサイトが開きます（無料で見られます）。</p>
        <div className="chips">
          <a className="chip" href={`https://cookpad.com/jp/search/${q}`} target="_blank" rel="noopener noreferrer">
            クックパッド
          </a>
          <a className="chip" href={`https://www.kurashiru.com/search?query=${q}`} target="_blank" rel="noopener noreferrer">
            クラシル
          </a>
        </div>
      </details>
    </Sheet>
  );
}
