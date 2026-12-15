"use client";
// ============================================================
// 数日分の献立を表示する部品です（「ごはんを決める」画面で使います）。
// 見やすさのために：
//   ・一番上に「次に作るごはん」と、そのために買い足す食材と量を大きく出す
//     （進む操作は、画面の下の大きなボタンで行います）
//   ・材料は札（チップ）で表示：緑＝在庫あり、オレンジ＝買い足す、灰色＝調味料
//   ・作り方は押すと開く（「次に作るごはん」だけ最初から開く）
//   ・作り終えたレシピは小さくたたむ
//   ・期限より後の日に入っている材料があれば「今日に移す」を出す
// ============================================================

import Link from "next/link";
import { dayLabel, lateIngredients, moveRecipe, planDayDate, type LateIngredient } from "@/lib/planSchedule";
import { formatShort } from "@/lib/dates";
import { allRecipes, buyLabel, isUntracked, missingForRecipe, nextRecipe, unusedUrgent, type Missing } from "@/lib/planUtils";
import { foodEmoji } from "@/lib/foodEmoji";
import { cookHref } from "@/lib/flow";
import { fmtAmount } from "@/lib/amount";
import { useStore } from "./StoreProvider";
import type { Ingredient, Plan, Recipe } from "@/lib/types";

interface Props {
  plan: Plan;
  items: Ingredient[];
  /** 足りない食材を買い物リストに入れて、買い物の画面へ進みます */
  onShop: (list: Missing[], recipe: Recipe | null) => void;
  /** 献立を作り直す（決める画面を開く） */
  onRemake: () => void;
}

export function PlanView({ plan, items, onShop, onRemake }: Props) {
  const { today, notify, update } = useStore();
  const next = nextRecipe(plan, items, today);
  // 早めに使いたいのに、献立（まだ作っていないレシピ）に、期限までに入っていない食材
  const missed = unusedUrgent(plan, items, today);
  // 期限より後の日に入っている材料（レシピごと）
  const late = lateIngredients(plan, items, today);
  const nextMissing = next ? missingForRecipe(next, items) : [];
  const all = allRecipes(plan);
  const doneCount = all.filter((r) => plan.doneRecipeIds.includes(r.id)).length;

  return (
    <div>
      {/* 進み具合 */}
      <div className="progress" aria-label={`${all.length}品中${doneCount}品作りました`}>
        {all.map((r) => (
          <span key={r.id} className={plan.doneRecipeIds.includes(r.id) ? "dot done" : r.id === next?.id ? "dot now" : "dot"} />
        ))}
        <span className="muted small">
          {doneCount}/{all.length}品 作りました
        </span>
      </div>

      {next && (
        <div className="hero mint">
          <p className="hero-label">次に作るごはん</p>
          <p className="hero-title" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            🍳
            {next.name}
            {next.minutes !== null && <span className="time-pill">約{next.minutes}分</span>}
          </p>
          {nextMissing.length === 0 ? (
            <p style={{ margin: "0 0 4px", fontWeight: 600 }}>✅ 今ある食材で作れます</p>
          ) : (
            <>
              <p style={{ margin: "0 0 6px", fontWeight: 600 }}>このために買い足す食材と量：</p>
              <div className="chips">
                {nextMissing.map((m) => (
                  <span key={m.name} className="ing need">
                    {m.name} {buyLabel(m.name, m.amount, m.unit)}
                    <span className="small">（使うのは{fmtAmount(m.amount, m.unit)}）</span>
                  </span>
                ))}
              </div>
            </>
          )}
          <p className="small" style={{ margin: "8px 0 0" }}>
            下のボタンで{nextMissing.length ? "買い物か、" : ""}作る画面へ進みます。
          </p>
        </div>
      )}

      {missed.length > 0 && (
        <div className="notice warn">
          <p style={{ margin: "0 0 6px", fontWeight: 700 }}>⚠️ 早めに使いたい食材が、期限までに使う予定になっていません</p>
          <p style={{ margin: "0 0 6px" }}>
            {missed.map((n) => `${foodEmoji(n)} ${n}`).join("　")}
          </p>
          <p className="small" style={{ margin: "0 0 8px" }}>
            {late.size > 0 ? "下の料理の「今日に移す」を押すか、" : ""}献立を作り直すと、間に合うようにできます。
          </p>
          <button className="secondary small-btn" onClick={onRemake}>
            献立を作り直す
          </button>
        </div>
      )}
      {plan.comment && <p className="muted small">💬 {plan.comment}</p>}

      {/* 材料の札の色の説明（全レシピ共通なので1回だけ） */}
      <p className="legend">
        材料の色：
        <span className="ing have mini">✓ 在庫あり</span>
        <span className="ing need mini">買う</span>
        <span className="ing seasoning mini">調味料</span>
      </p>

      {plan.days.map((day) => (
        <section key={day.day}>
          <h2 className="day-head">
            <span className="day-pill">{day.day}日目</span>
            <span className="muted small">
              {formatShort(planDayDate(plan, day.day))}
              {dayLabel(planDayDate(plan, day.day), today) && `・${dayLabel(planDayDate(plan, day.day), today)}`}
            </span>
          </h2>
          {day.recipes.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              items={items}
              done={plan.doneRecipeIds.includes(r.id)}
              isNext={r.id === next?.id}
              late={late.get(r.id) ?? []}
              onMoveToday={() => {
                const before = plan;
                update((d) => (d.plan ? { ...d, plan: moveRecipe(d.plan, r.id, today) } : d));
                notify(`📅「${r.name}」を今日（${formatShort(today)}）に移しました`, () => update((d) => ({ ...d, plan: before })));
              }}
              onShop={(list) => onShop(list, r)}
            />
          ))}
        </section>
      ))}

      {plan.shopping.length > 0 && (
        <div className="card">
          <h3>🛒 この献立全体で買い足す食材</h3>
          <div className="chips">
            {plan.shopping.map((s, i) => (
              <span key={i} className="ing need">
                {s.name} {buyLabel(s.name, s.amount, s.unit)}
              </span>
            ))}
          </div>
          <p className="small muted">まとめて買っておくと、何日分かの買い物が1回で済みます。</p>
          <button
            className="secondary full"
            onClick={() =>
              onShop(
                plan.shopping.map((s) => ({ name: s.name, amount: s.amount ?? 0, unit: s.unit, forRecipe: s.forRecipe })),
                next,
              )
            }
          >
            まとめて買い物リストに入れる
          </button>
        </div>
      )}
    </div>
  );
}

/** 量の表示は lib/amount.ts にまとめました（ほかの画面からも使えるよう、ここからも出しておきます） */
export { fmtAmount };

function RecipeCard({
  recipe,
  items,
  done,
  isNext,
  late,
  onMoveToday,
  onShop,
}: {
  recipe: Recipe;
  items: Ingredient[];
  done: boolean;
  isNext: boolean;
  /** 期限に間に合わない材料（作る予定の日より前に期限になる物） */
  late: LateIngredient[];
  onMoveToday: () => void;
  onShop: (list: Missing[]) => void;
}) {
  // 作り終えたレシピは、名前だけの小さな行にします
  if (done) {
    return (
      <div className="card recipe done-card">
        <span>✓ {recipe.name}</span>
        <span className="muted small">作りました</span>
      </div>
    );
  }

  const missing = missingForRecipe(recipe, items);
  return (
    <div className={`card recipe ${isNext ? "is-next" : ""}`}>
      <h3 style={{ minWidth: 0, overflowWrap: "anywhere", marginBottom: 2 }}>{recipe.name}</h3>
      {recipe.minutes !== null && (
        <div className="pill-row">
          <span className="time-pill">約{recipe.minutes}分</span>
        </div>
      )}
      {late.length > 0 && (
        <div className="notice warn late-warn" role="alert">
          <span>
            ⏰ {late.map((x) => `${x.name}の期限（${formatShort(x.expiry)}）`).join("・")}より後の日になっています
          </span>
          <button className="small-btn" onClick={onMoveToday}>
            今日に移す
          </button>
        </div>
      )}
      {recipe.why && <p className="why">💡 {recipe.why}</p>}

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

      <details open={isNext}>
        <summary>作り方（{recipe.steps.length}手順）</summary>
        <ol className="steps">
          {recipe.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </details>

      {/* 「次に作るごはん」以外も、ここから作る・買いに行くができます */}
      {!isNext && (
        <div className="btn-row">
          <Link className="btn secondary small-btn" href={cookHref(recipe.id)}>
            🍳 これを先に作る
          </Link>
          {missing.length > 0 && (
            <button className="ghost" onClick={() => onShop(missing)}>
              🛒 足りない物を買う
            </button>
          )}
        </div>
      )}
    </div>
  );
}
