"use client";
// ============================================================
// 「レシピ」画面です。
// アプリの見本レシピ（約110品）と、保存したレシピ（レシピ帳）を、
// 「今の冷蔵庫を使い切れる順」に並べて見られます。
//   ・上の「早めに使う」の札を押すと、その食材を使うレシピだけになります
//   ・「作れる」「15分以内」「⭐保存」などで絞り込めます
//   ・料理名や食材名で検索できます
//   ・ほうれん草→小松菜のような「代わりの食材」は、冷蔵庫にあるほうに置きかえて表示します
// 冷蔵庫の食材の小窓から「この食材のレシピ」を押すと、?ing=食材名 付きで開きます。
// ============================================================

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { RecipeSheet } from "@/components/RecipeSheet";
import { Sheet } from "@/components/Sheet";
import { SAMPLE_RECIPES } from "@/lib/sampleRecipes";
import { adaptRecipe, matchRecipe, recipeUses, type StockRow } from "@/lib/recipeMatch";
import { prioritize } from "@/lib/priority";
import { isLeftoverDish } from "@/lib/inventory";
import { avoidedIn } from "@/lib/planUtils";
import { basicNormalize, sameIngredient } from "@/lib/normalize";
import { foodEmoji } from "@/lib/foodEmoji";
import { hasSameName, isSaved, parseMyRecipe } from "@/lib/myRecipes";
import { scaleRecipe, servingsOf } from "@/lib/servings";
import type { Recipe } from "@/lib/types";

const FILTERS = ["すべて", "作れる", "15分以内", "⭐保存", "主菜", "副菜", "汁物", "主食"] as const;
type Filter = (typeof FILTERS)[number];

export default function RecipesPage() {
  const { data, ready, today } = useStore();
  const [query, setQuery] = useState("");
  const [ingFilter, setIngFilter] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("すべて");
  const [openId, setOpenId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [limit, setLimit] = useState(30);

  // ?ing=小松菜 のように食材名が付いて開かれたら、その食材で絞り込みます
  useEffect(() => {
    const ing = new URLSearchParams(window.location.search).get("ing");
    if (ing) setIngFilter(ing);
  }, []);

  // 在庫（目安を過ぎた物は使わない）を、期限の近い順に
  const ordered = useMemo(() => prioritize(data.items.filter((x) => x.amount > 0), today), [data.items, today]);
  const rows: StockRow[] = useMemo(
    () => ordered.filter((p) => p.daysLeft >= 0 && !isLeftoverDish(p.item)).map((p) => ({ name: p.item.name, amount: p.item.amount, unit: p.item.unit, expiry: p.expiry.date })),
    [ordered],
  );
  const urgent = [...new Set(ordered.filter((p) => p.daysLeft >= 0 && p.daysLeft <= 2 && !isLeftoverDish(p.item)).map((p) => p.item.name))];

  // 見本＋保存したレシピ（同じ id は1つに）。苦手・アレルギーの食材を含む物は外します
  // 量は設定の人数分にそろえます（見本は1人分）
  const servings = servingsOf(data.settings);
  const library = useMemo(() => {
    const all: Recipe[] = SAMPLE_RECIPES.map((r) => ({ ...r, why: "" }));
    for (const r of data.saved) if (!all.some((x) => x.id === r.id)) all.push(r);
    return all.map((r) => scaleRecipe(r, servings));
  }, [data.saved, servings]);
  const allowed = library.filter((r) => avoidedIn(r, data.settings).length === 0);
  const hidden = library.length - allowed.length;

  const list = useMemo(() => {
    const q = basicNormalize(query);
    return allowed
      .map((base) => {
        const { recipe, swaps } = adaptRecipe(base, rows);
        return { base, recipe, swaps, info: matchRecipe(recipe, rows, today), saved: isSaved(data.saved, base) };
      })
      .filter(({ base, recipe, info, saved }) => {
        if (ingFilter && !recipeUses(recipe, ingFilter) && !recipeUses(base, ingFilter)) return false;
        if (q && !basicNormalize(recipe.name).includes(q) && !recipe.ingredients.some((i) => basicNormalize(i.name).includes(q) || sameIngredient(i.name, query))) return false;
        switch (filter) {
          case "作れる":
            return info.have === info.total;
          case "15分以内":
            return recipe.minutes !== null && recipe.minutes <= 15;
          case "⭐保存":
            return saved;
          case "すべて":
            return true;
          default:
            return recipe.kind === filter;
        }
      })
      // 探す言葉があるときは、料理名が合う物を先に（同じ名前 → 名前に含む → 材料だけ合う物の順）
      .sort((a, b) => nameRank(b.recipe.name) - nameRank(a.recipe.name) || b.info.score - a.info.score || (a.recipe.minutes ?? 99) - (b.recipe.minutes ?? 99));
    function nameRank(name: string): number {
      if (!q) return 0;
      const n = basicNormalize(name);
      return n === q ? 2 : n.includes(q) ? 1 : 0;
    }
  }, [allowed, rows, today, query, ingFilter, filter, data.saved]);

  if (!ready) return <p className="muted">読み込み中…</p>;
  const open = list.find((x) => x.recipe.id === openId);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>レシピ</h1>
          <p className="page-sub">今の冷蔵庫を使い切れる順に並んでいます</p>
        </div>
        <button className="secondary small-btn" onClick={() => setFormOpen(true)}>
          ＋ 登録
        </button>
      </header>

      {urgent.length > 0 && (
        <div className="urgent-strip">
          <span className="small strong">🔥 早めに使う：</span>
          {urgent.map((n) => (
            <button
              key={n}
              className={`chip small-btn ${ingFilter === n ? "on" : ""}`}
              aria-pressed={ingFilter === n}
              onClick={() => setIngFilter(ingFilter === n ? null : n)}
            >
              {foodEmoji(n)} {n}
            </button>
          ))}
        </div>
      )}

      <input
        className="search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="🔍 料理名・食材で探す（例：卵）"
        aria-label="レシピを検索"
      />

      <div className="scroll-chips" role="group" aria-label="絞り込み">
        {FILTERS.map((f) => (
          <button key={f} className={`chip ${filter === f ? "on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>

      {ingFilter && (
        <p className="small">
          <button className="chip small-btn on" onClick={() => setIngFilter(null)} aria-label={`${ingFilter}の絞り込みを外す`}>
            {foodEmoji(ingFilter)} {ingFilter}を使う ✕
          </button>
        </p>
      )}

      {list.length === 0 ? (
        <div className="card empty">
          <div className="big-emoji">🔍</div>
          <p>
            <strong>見つかりませんでした</strong>
          </p>
          <p className="small muted">
            {ingFilter ? `${ingFilter}を使う見本レシピがありません。` : "条件を変えてみてください。"}「献立」画面の「Claudeに相談する」なら、どんな食材でも考えてもらえます。
          </p>
        </div>
      ) : (
        <div className="recipe-list">
          {list.slice(0, limit).map(({ recipe, info, saved }) => {
            const main = recipe.ingredients.find((i) => i.amount !== null)?.name ?? recipe.name;
            return (
              <button key={recipe.id} className="recipe-row" onClick={() => setOpenId(recipe.id)}>
                <span className="recipe-emoji" aria-hidden>
                  {foodEmoji(main)}
                </span>
                <span className="recipe-text">
                  <span className="recipe-name">
                    {saved && <span aria-label="保存済み">⭐ </span>}
                    {recipe.name}
                  </span>
                  <span className="recipe-meta">
                    {recipe.minutes !== null && <span>⏱{recipe.minutes}分</span>}
                    {info.total > 0 && info.have === info.total ? (
                      <span className="ok-text">✅ 今ある物で作れる</span>
                    ) : (
                      <span>
                        材料 {info.have}/{info.total}
                      </span>
                    )}
                  </span>
                  {info.urgentUsed.length > 0 && <span className="fire">🔥 {info.urgentUsed.join("・")}を使い切れる</span>}
                </span>
                <span className="recipe-go" aria-hidden>
                  ›
                </span>
              </button>
            );
          })}
          {list.length > limit && (
            <button className="secondary full" onClick={() => setLimit(limit + 30)}>
              もっと見る（あと{list.length - limit}品）
            </button>
          )}
        </div>
      )}
      {hidden > 0 && <p className="muted small">苦手・アレルギーの食材を含む {hidden} 品は表示していません。</p>}

      {open && <RecipeSheet recipe={open.recipe} swaps={open.swaps} onClose={() => setOpenId(null)} />}
      {formOpen && <MyRecipeForm onClose={() => setFormOpen(false)} />}
    </>
  );
}

/** 自分のレシピを登録する小窓 */
function MyRecipeForm({ onClose }: { onClose: () => void }) {
  const { data, update, notify } = useStore();
  const [v, setV] = useState({ name: "", minutes: "", ingredients: "", steps: "" });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  function save() {
    const r = parseMyRecipe(v);
    if (!r.ok) return setError(r.error);
    if (hasSameName(data.saved, r.recipe.name) && !window.confirm("同じ名前のレシピがあります。もう1つ登録しますか？")) return;
    // 登録したときの人数分のレシピとして覚えます
    const n = servingsOf(data.settings);
    const recipe = n > 1 ? { ...r.recipe, servings: n } : r.recipe;
    update((d) => ({ ...d, saved: [...d.saved, recipe] }));
    notify(`⭐「${r.recipe.name}」をレシピ帳に登録しました`);
    onClose();
  }

  return (
    <Sheet title="自分のレシピを登録" onClose={onClose}>
      <p className="small muted">登録したレシピは「⭐保存」に入り、「お試しで作る」の献立にも使われます。</p>
      <div className="field">
        <label htmlFor="my-name">料理名</label>
        <input id="my-name" value={v.name} onChange={set("name")} placeholder="例：実家の肉じゃが" />
      </div>
      <div className="field">
        <label htmlFor="my-min">時間（分・なくてもOK）</label>
        <input id="my-min" inputMode="numeric" value={v.minutes} onChange={set("minutes")} placeholder="例：20" />
      </div>
      <div className="field">
        <label htmlFor="my-ing">材料（1行に1つ）</label>
        <textarea id="my-ing" value={v.ingredients} onChange={set("ingredients")} placeholder={"玉ねぎ 1個\n豚こま肉 150g\nキャベツ 1/4玉\nしょうゆ 大さじ1"} style={{ minHeight: 110 }} />
        <p className="small muted">「しょうゆ 大さじ1」のような調味料は、冷蔵庫から引きません。</p>
      </div>
      <div className="field">
        <label htmlFor="my-steps">作り方（1行に1手順）</label>
        <textarea id="my-steps" value={v.steps} onChange={set("steps")} placeholder={"野菜を切る\n肉を炒める\n10分煮る"} style={{ minHeight: 100 }} />
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="full" onClick={save}>
        登録する
      </button>
    </Sheet>
  );
}
