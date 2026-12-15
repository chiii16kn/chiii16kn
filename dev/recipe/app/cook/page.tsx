"use client";
// ============================================================
// 「作る」画面です（流れの ④作る → ⑤整理）。
//   1. レシピ：使う食材と量、手順、調理時間の目安。足りない物があれば、買い物へも進めます
//   2. 「作った！」→ 使った量の確認 → 冷蔵庫から引く
//   3. 余りの整理 → 終わったらホームへ
// どのレシピかは、アドレスの ?id=…（献立の中のレシピの id）で決めます。
// 途中で閉じても、ホームの「続きから」でこの画面に戻れるよう、今の段階を保存します。
// ============================================================

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/components/StoreProvider";
import { FlowSteps, NextBar } from "@/components/Flow";
import { CookConfirm, TidyStep } from "@/components/CookFlow";
import { Disclaimer } from "@/components/Disclaimer";
import { cookHref, endFlow, findPlanRecipe, withFlow } from "@/lib/flow";
import { isUntracked, mergeShopping, missingForRecipe } from "@/lib/planUtils";
import { fmtAmount } from "@/lib/amount";
import { foodEmoji } from "@/lib/foodEmoji";
import { newId } from "@/lib/ids";

export default function CookPage() {
  // useSearchParams（アドレスの ?id=… を読む）を使う画面は、Suspense で包む決まりです
  return (
    <Suspense fallback={<p className="muted">読み込み中…</p>}>
      <CookByAddress />
    </Suspense>
  );
}

/**
 * 段階の帯で「作る」⇔「整理」を押すと、同じ画面のままアドレスだけが変わります。
 * key にアドレスを渡して、アドレスが変わったら画面を最初から作り直し、押した段階を表示します。
 */
function CookByAddress() {
  const params = useSearchParams();
  return <Cook key={params.toString()} />;
}

type Stage = "view" | "confirm" | "tidy";

function Cook() {
  const { data, update, ready, today, notify } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id");
  const recipe = findPlanRecipe(data.plan, id);
  // 「続きから：余りを整理する」で開いたときは、整理の段階から始めます
  const resumeTidy = params.get("step") === "tidy" && data.flow?.step === "tidy" && data.flow.recipeId === id;
  const [stage, setStage] = useState<Stage | null>(null);
  const [tidyIds, setTidyIds] = useState<string[]>([]);
  const current: Stage = stage ?? (resumeTidy ? "tidy" : "view");
  const ids = stage === null && resumeTidy ? (data.flow?.itemIds ?? []) : tidyIds;

  // この画面を開いたら「今は④作る」としおりを挟みます（整理の途中なら、そのまま）
  const recipeId = recipe?.id;
  const recipeName = recipe?.name;
  const done = !!recipe && !!data.plan?.doneRecipeIds.includes(recipe.id);
  useEffect(() => {
    if (!ready || !recipeId || !recipeName || done || resumeTidy) return;
    update((d) => (d.flow?.step === "cook" && d.flow.recipeId === recipeId ? d : withFlow(d, "cook", today, { id: recipeId, name: recipeName })));
  }, [ready, recipeId, recipeName, done, resumeTidy, today, update]);

  if (!ready) return <p className="muted">読み込み中…</p>;

  if (!recipe) {
    return (
      <>
        <FlowSteps current="cook" />
        <div className="card">
          <p>このレシピは、今の献立にありません（献立を作り直したのかもしれません）。</p>
        </div>
        <NextBar actions={[{ label: "🍳 ごはんを決める画面へ", href: "/suggest" }]} />
      </>
    );
  }

  // ---------- ⑤ 余りの整理 ----------
  if (current === "tidy") {
    return (
      <>
        <FlowSteps current="tidy" />
        <p className="muted small" style={{ marginTop: 0 }}>
          🍳 {recipe.name}
        </p>
        <TidyStep
          itemIds={ids}
          onDone={() => {
            update((d) => endFlow(d));
            router.push("/");
          }}
        />
      </>
    );
  }

  // ---------- ④ 使った量の確認 ----------
  if (current === "confirm") {
    return (
      <>
        <FlowSteps current="cook" />
        <p className="muted small" style={{ marginTop: 0 }}>
          🍳 {recipe.name}
        </p>
        <CookConfirm
          recipe={recipe}
          onBack={() => setStage("view")}
          onCooked={(touched) => {
            // 整理の途中で閉じても戻れるよう、整理する食材も一緒に覚えておきます
            update((d) => withFlow(d, "tidy", today, recipe, touched));
            setTidyIds(touched);
            setStage("tidy");
            // アドレスも「整理」にしておくと、段階の帯から「作る」に戻ったり、また「整理」に来たりできます
            router.replace(cookHref(recipe.id, "tidy"));
            window.scrollTo({ top: 0 });
          }}
        />
      </>
    );
  }

  // ---------- ④ レシピを見る ----------
  const missing = missingForRecipe(recipe, data.items);

  function goShopping() {
    const adds = missing.map((m) => ({ id: newId(), name: m.name, amount: m.amount > 0 ? m.amount : null, unit: m.unit, forRecipe: recipe!.name, checked: false }));
    update((d) => withFlow({ ...d, shopping: mergeShopping(d.shopping, adds) }, "shop", today, recipe));
    notify(`🛒 買い物リストに ${adds.length} 件入れました`);
    router.push("/shopping");
  }

  return (
    <>
      <FlowSteps current="cook" />
      <header className="page-header">
        <div>
          <h1 style={{ overflowWrap: "anywhere" }}>{recipe.name}</h1>
          <p className="page-sub">{recipe.minutes !== null ? `調理時間の目安：約${recipe.minutes}分` : "調理時間：書いてありません"}</p>
        </div>
      </header>
      <Disclaimer />
      {done && <div className="notice info">この料理は「作った」になっています。</div>}
      {recipe.why && <p className="why">💡 {recipe.why}</p>}

      <h2>使う食材と量</h2>
      <ul className="ing-list">
        {recipe.ingredients.map((ing, i) => {
          const lack = !isUntracked(ing) && missing.some((m) => m.name === ing.name && m.unit === ing.unit);
          return (
            <li key={i} className={isUntracked(ing) ? "seasoning" : lack ? "need" : "have"}>
              <span aria-hidden>{isUntracked(ing) ? "🧂" : foodEmoji(ing.name)}</span>
              <span className="ing-name">{ing.name}</span>
              <span className="ing-amount">{isUntracked(ing) ? ing.unit : fmtAmount(ing.amount, ing.unit)}</span>
              <span className="ing-state">{isUntracked(ing) ? "調味料" : lack ? "足りない" : "✓ ある"}</span>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <div className="notice warn">
          <p style={{ margin: "0 0 8px" }}>
            足りない食材があります：{missing.map((m) => `${m.name} ${fmtAmount(m.amount, m.unit)}`).join("・")}
          </p>
          <button className="secondary small-btn" onClick={goShopping}>
            🛒 足りない物を買いに行く
          </button>
        </div>
      )}

      <h2>作り方</h2>
      <ol className="steps big-steps">
        {recipe.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <p className="muted small">
        <Link href="/suggest">← 献立にもどる</Link>
      </p>

      <NextBar actions={done ? [{ label: "🏠 ホームへ", href: "/" }] : [{ label: "🍳 作った！", onClick: () => setStage("confirm") }]} />
    </>
  );
}
