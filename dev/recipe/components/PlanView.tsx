"use client";
// ============================================================
// 数日分の献立を表示する部品です。
// ・次に作るレシピと、そのために買い足す食材を一番上に出します
// ・各レシピに、材料と量（在庫の有無）、手順、調理時間の目安を出します
// ・「作った」ボタンで、在庫から引く確認画面を開きます
// ============================================================

import { addDays, formatShort } from "@/lib/dates";
import { allRecipes, isUntracked, missingForRecipe, nextRecipe, stockAmount, type Missing } from "@/lib/planUtils";
import type { Ingredient, Plan, Recipe } from "@/lib/types";

interface Props {
  plan: Plan;
  items: Ingredient[];
  onCook: (recipe: Recipe) => void;
  onAddShopping: (list: Missing[], forRecipe: string) => void;
}

export function PlanView({ plan, items, onCook, onAddShopping }: Props) {
  const next = nextRecipe(plan);
  const nextMissing = next ? missingForRecipe(next, items) : [];
  const allDone = allRecipes(plan).length > 0 && !next;

  return (
    <div>
      {plan.comment && <p className="muted">{plan.comment}</p>}

      {next && (
        <div className="card" style={{ borderColor: "var(--accent)", borderWidth: 2 }}>
          <p className="muted small" style={{ margin: 0 }}>
            次に作るレシピ
          </p>
          <h3 style={{ margin: "2px 0 6px" }}>{next.name}</h3>
          {nextMissing.length === 0 ? (
            <p className="small">✅ 今の在庫で作れます。</p>
          ) : (
            <>
              <p className="small lack">買い足す食材：{nextMissing.map(fmtMissing).join("、")}</p>
              <button className="secondary small-btn" onClick={() => onAddShopping(nextMissing, next.name)}>
                🛒 買い物リストに入れる
              </button>
            </>
          )}
        </div>
      )}
      {allDone && <div className="notice info">この献立はすべて作り終えました。おつかれさまでした！新しい提案を作れます。</div>}

      {plan.days.map((day) => (
        <section key={day.day}>
          <div className="day-title">
            <h2>{day.day}日目</h2>
            <span className="muted small">
              {formatShort(addDays(plan.createdOn, day.day - 1))}
              {day.day === 1 && "（今日）"}
            </span>
          </div>
          {day.recipes.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              items={items}
              done={plan.doneRecipeIds.includes(r.id)}
              onCook={() => onCook(r)}
              onAddShopping={onAddShopping}
            />
          ))}
        </section>
      ))}

      {plan.shopping.length > 0 && (
        <div className="card">
          <h3>この献立で買い足す食材（全体）</h3>
          <ul>
            {plan.shopping.map((s, i) => (
              <li key={i}>
                {s.name} {s.amount !== null ? `${s.amount}${s.unit}` : s.unit}
                {s.forRecipe && <span className="muted small">（{s.forRecipe}）</span>}
              </li>
            ))}
          </ul>
          <button
            className="secondary full"
            onClick={() =>
              onAddShopping(
                plan.shopping.map((s) => ({ name: s.name, amount: s.amount ?? 0, unit: s.unit, forRecipe: s.forRecipe })),
                "",
              )
            }
          >
            🛒 全部を買い物リストに入れる
          </button>
        </div>
      )}
    </div>
  );
}

function fmtMissing(m: Missing): string {
  return m.amount > 0 ? `${m.name} ${m.amount}${m.unit}` : m.name;
}

/** 量の表示：0.5 → 1/2 のように読みやすくします */
export function fmtAmount(amount: number | null, unit: string): string {
  if (amount === null) return unit || "適量";
  const frac: Record<string, string> = { "0.25": "1/4", "0.5": "1/2", "0.75": "3/4", "0.33": "1/3" };
  const s = frac[String(amount)] ?? String(amount);
  return `${s}${unit}`;
}

function RecipeCard({
  recipe,
  items,
  done,
  onCook,
  onAddShopping,
}: {
  recipe: Recipe;
  items: Ingredient[];
  done: boolean;
  onCook: () => void;
  onAddShopping: Props["onAddShopping"];
}) {
  const missing = missingForRecipe(recipe, items);
  return (
    <div className="card recipe" style={done ? { opacity: 0.7 } : undefined}>
      <div className="card-row">
        <h3>{recipe.name}</h3>
        <span className="muted small">⏱ {recipe.minutes !== null ? `約${recipe.minutes}分` : "時間不明"}</span>
      </div>
      {recipe.why && <p className="small">💡 {recipe.why}</p>}

      <strong className="small">材料（1人分）</strong>
      <ul className="small">
        {recipe.ingredients.map((ing, i) => {
          const lack = missing.find((m) => m.name === ing.name && m.unit === ing.unit);
          const have = isUntracked(ing) ? null : stockAmount(items, ing.name, ing.unit);
          return (
            <li key={i}>
              {ing.name} {fmtAmount(ing.amount, ing.unit)}{" "}
              {isUntracked(ing) ? (
                <span className="muted">（調味料など）</span>
              ) : lack ? (
                <span className="lack">（不足 {fmtAmount(lack.amount, lack.unit)}）</span>
              ) : (
                <span className="done-mark">（在庫あり{have?.uncomparable ? "・単位違い" : ""}）</span>
              )}
            </li>
          );
        })}
      </ul>

      <details open={!done}>
        <summary>作り方</summary>
        <ol className="small">
          {recipe.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </details>

      {done ? (
        <p className="done-mark">✓ 作りました</p>
      ) : (
        <div className="btn-row">
          {missing.length > 0 && (
            <button className="secondary small-btn" onClick={() => onAddShopping(missing, recipe.name)}>
              🛒 不足分を買い物リストへ
            </button>
          )}
          <button className="small-btn" onClick={onCook}>
            🍳 作った
          </button>
        </div>
      )}
    </div>
  );
}
