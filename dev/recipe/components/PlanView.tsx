"use client";
// ============================================================
// 数日分の献立を表示する部品です。
// 見やすさのために：
//   ・一番上に「次に作るレシピ」を大きく出し、そこから「作った」を押せるようにする
//   ・材料は札（チップ）で表示：緑＝在庫あり、オレンジ＝買い足す、灰色＝調味料
//   ・作り方は押すと開く（「次に作るレシピ」だけ最初から開く）
//   ・作り終えたレシピは小さくたたむ
// ============================================================

import { dayLabel, lateIngredients, moveRecipe, planDayDate, type LateIngredient } from "@/lib/planSchedule";
import { planText, shareText } from "@/lib/share";
import { servingsLabel } from "@/lib/servings";
import Link from "next/link";
import { useState } from "react";
import { addDays, formatShort } from "@/lib/dates";
import { allRecipes, buyLabel, isUntracked, missingForRecipe, nextRecipe, unusedUrgent, type Missing } from "@/lib/planUtils";
import { isSaved, toggleSaved } from "@/lib/myRecipes";
import { foodEmoji } from "@/lib/foodEmoji";
import { useStore } from "./StoreProvider";
import { CookMode } from "./CookMode";
import type { Ingredient, Plan, Recipe } from "@/lib/types";

interface Props {
  plan: Plan;
  items: Ingredient[];
  onCook: (recipe: Recipe) => void;
  onAddShopping: (list: Missing[], forRecipe: string) => void;
}

export function PlanView({ plan, items, onCook, onAddShopping }: Props) {
  const { today, notify, update } = useStore();
  const [cookMode, setCookMode] = useState<Recipe | null>(null);

  /** 献立を家族や同居人に送ります（共有画面がなければコピー） */
  async function sendPlan() {
    const r = await shareText(planText(plan));
    if (r === "copied") notify("📋 献立をコピーしました。LINEなどに貼り付けて送れます");
    if (r === "error") notify("送れませんでした。もう一度お試しください");
  }
  const next = nextRecipe(plan, items, today);
  // 早めに使いたいのに、献立（まだ作っていないレシピ）に入っていない食材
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

      {next ? (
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
              <p style={{ margin: "0 0 6px", fontWeight: 600 }}>買い足す食材：</p>
              <div className="chips">
                {nextMissing.map((m) => (
                  <span key={m.name} className="ing need">
                    {m.name} {fmtAmount(m.amount, m.unit)}
                  </span>
                ))}
              </div>
            </>
          )}
          <div className="btn-row">
            <button className="secondary" onClick={() => setCookMode(next)}>
              👩‍🍳 作り方を見る
            </button>
            <button onClick={() => onCook(next)}>🍳 作った！</button>
          </div>
          <div className="btn-row">
            {nextMissing.length > 0 && (
              <button className="secondary" onClick={() => onAddShopping(nextMissing, next.name)}>
                🛒 買い物リストへ
              </button>
            )}
          </div>
        </div>
      ) : (
        all.length > 0 && <div className="notice info">この献立はすべて作り終えました。おつかれさまでした！右上の「作り直す」から次の献立を作れます。</div>
      )}

      {missed.length > 0 && (
        <div className="notice warn">
          <p style={{ margin: "0 0 6px", fontWeight: 700 }}>⚠️ 早めに使いたい食材が、期限までに使う予定になっていません</p>
          <div className="chips">
            {missed.map((n) => (
              <Link key={n} className="chip small-btn" href={`/recipes?ing=${encodeURIComponent(n)}`}>
                {foodEmoji(n)} {n}のレシピを探す
              </Link>
            ))}
          </div>
          <p className="small" style={{ margin: "6px 0 0" }}>
            {late.size > 0 ? "下の料理の「今日に移す」を押すか、" : ""}右上の「作り直す」で献立を作り直すと、間に合うようにできます。
          </p>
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
              onCook={() => onCook(r)}
              onCookMode={() => setCookMode(r)}
              onAddShopping={onAddShopping}
            />
          ))}
        </section>
      ))}

      {plan.shopping.length > 0 && (
        <div className="card">
          <h3>🛒 この献立で買い足す食材</h3>
          <div className="chips">
            {plan.shopping.map((s, i) => (
              <span key={i} className="ing need">
                {s.name} {buyLabel(s.name, s.amount, s.unit)}
              </span>
            ))}
          </div>
          <button
            className="secondary full"
            style={{ marginTop: 10 }}
            onClick={() =>
              onAddShopping(
                plan.shopping.map((s) => ({ name: s.name, amount: s.amount ?? 0, unit: s.unit, forRecipe: s.forRecipe })),
                "",
              )
            }
          >
            全部を買い物リストに入れる
          </button>
        </div>
      )}
      <button className="ghost full" style={{ marginTop: 6 }} onClick={() => void sendPlan()}>
        📤 献立をLINEなどで送る
      </button>
      {cookMode && (
        <CookMode
          recipe={cookMode}
          onClose={() => setCookMode(null)}
          onDone={() => {
            const r = cookMode;
            setCookMode(null);
            onCook(r);
          }}
        />
      )}
    </div>
  );
}

/** 量の表示は lib/amount.ts にまとめました（ほかの画面からも使えるよう、ここからも出しておきます） */
import { fmtAmount } from "@/lib/amount";
export { fmtAmount };

function RecipeCard({
  recipe,
  items,
  done,
  isNext,
  late,
  onMoveToday,
  onCook,
  onCookMode,
  onAddShopping,
}: {
  recipe: Recipe;
  items: Ingredient[];
  done: boolean;
  isNext: boolean;
  /** 期限に間に合わない材料（作る予定の日より前に期限になる物） */
  late: LateIngredient[];
  onMoveToday: () => void;
  onCook: () => void;
  onCookMode: () => void;
  onAddShopping: Props["onAddShopping"];
}) {
  const { data, update, notify } = useStore();
  const saved = isSaved(data.saved, recipe);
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
      {/* 料理名と☆。時間・人数は名前の下の行に出します（長い名前でも画面からはみ出さないように） */}
      <div className="card-row">
        <h3 style={{ minWidth: 0, overflowWrap: "anywhere" }}>{recipe.name}</h3>
        <span style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
          <button
            className="star"
            aria-pressed={saved}
            aria-label={saved ? "レシピ帳から外す" : "レシピ帳に保存"}
            onClick={() => {
              update((d) => ({ ...d, saved: toggleSaved(d.saved, recipe) }));
              notify(saved ? "レシピ帳から外しました" : "⭐ レシピ帳に保存しました");
            }}
          >
            {saved ? "★" : "☆"}
          </button>
        </span>
      </div>
      {(recipe.minutes !== null || servingsLabel(recipe)) && (
        <div className="pill-row">
          {recipe.minutes !== null && <span className="time-pill">約{recipe.minutes}分</span>}
          {servingsLabel(recipe) && <span className="time-pill mint">{servingsLabel(recipe)}</span>}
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

      <div className="btn-row">
        <button className="secondary" onClick={onCookMode}>
          👩‍🍳 作り方モード
        </button>
        <button className={isNext ? "" : "secondary"} onClick={onCook}>
          🍳 作った
        </button>
        {missing.length > 0 && (
          <button className="ghost" onClick={() => onAddShopping(missing, recipe.name)}>
            🛒 不足分をリストへ
          </button>
        )}
      </div>
    </div>
  );
}
