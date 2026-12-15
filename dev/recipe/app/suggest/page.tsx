"use client";
// ============================================================
// 「ごはんを決める」画面です（流れの ②）。
// ・献立がまだ無いとき（または「作り直す」）：
//     何日分・1日の品数・買い物するか を選び、
//     いちばん大きい「Claudeに相談する」（コピー → Claudeアプリ → 貼り付け）で献立を決めます。
//     Claude を使わずに試したいときは、小さな「お試し（見本レシピ）」も使えます。
// ・献立があるとき：次に作るごはんと、そのために買い足す食材と量を表示します。
//     画面の下の大きなボタンで「足りない物を買う」（③）か「作る」（④）へ進みます。
// ============================================================

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "@/components/StoreProvider";
import { PlanView } from "@/components/PlanView";
import { ClaudeBridge } from "@/components/ClaudeBridge";
import { Disclaimer } from "@/components/Disclaimer";
import { FlowSteps, NextBar } from "@/components/Flow";
import { buildTrialPlan } from "@/lib/trialPlan";
import { SAMPLE_RECIPES } from "@/lib/sampleRecipes";
import { buildRecipePrompt } from "@/lib/prompts";
import { parsePlanResponse } from "@/lib/planParse";
import { activeServings, tagPlanServings } from "@/lib/servings";
import { allRecipes, mergeShopping, missingForRecipe, nextRecipe, removeAvoided, type Missing } from "@/lib/planUtils";
import { cookHref, withFlow } from "@/lib/flow";
import { baseId } from "@/lib/myRecipes";
import { newId } from "@/lib/ids";
import type { Plan, Recipe } from "@/lib/types";

export default function SuggestPage() {
  const { data, update, ready, today, notify } = useStore();
  const router = useRouter();
  const [days, setDays] = useState(3);
  const [perDay, setPerDay] = useState(1);
  // 指示書：買い足しを前提にしてよい。最初から「買い物してもいい」にしておきます
  const [allowShopping, setAllowShopping] = useState(true);
  const [extra, setExtra] = useState("");
  const [showBuilder, setShowBuilder] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const plan = data.plan;
  const next = plan ? nextRecipe(plan, data.items, today) : null;
  // 献立が無い・全部作り終えた・「作り直す」を押した ときは、献立を決める画面を出します
  const builderOpen = showBuilder || !plan || !next;

  /** 新しい献立を保存します。苦手な食材を含むレシピは外します */
  function savePlan(p: Plan, extraWarnings: string[] = []) {
    const { plan: cleaned, removed } = removeAvoided(p, data.settings);
    const w = [...extraWarnings, ...removed.map((r) => `苦手・アレルギーの食材を含むため外しました：${r}`)];
    if (cleaned.days.length === 0) {
      setWarnings(w);
      notify("使えるレシピが残りませんでした。条件を変えてもう一度お試しください");
      return false;
    }
    update((d) => withFlow({ ...d, plan: cleaned }, "decide", today));
    setWarnings(w);
    setShowBuilder(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  }

  /** 足りない食材を買い物リストに入れて、買い物の画面へ進みます（③） */
  function goShopping(list: Missing[], recipe: Recipe | null) {
    const adds = list.map((m) => ({
      id: newId(),
      name: m.name,
      amount: m.amount > 0 ? m.amount : null,
      unit: m.unit,
      forRecipe: m.forRecipe ?? recipe?.name ?? "",
      checked: false,
    }));
    update((d) => withFlow({ ...d, shopping: mergeShopping(d.shopping, adds) }, "shop", today, recipe));
    notify(`🛒 買い物リストに ${adds.length} 件入れました`);
    router.push("/shopping");
  }

  function makeTrial() {
    // 作り直すときは、前の献立のレシピを出にくくして、別の組み合わせを提案します
    const avoid = plan ? allRecipes(plan).map((r) => baseId(r.id)) : [];
    const p = buildTrialPlan(data, today, { days, perDay, allowShopping, avoid });
    // 条件に合うレシピがなかったときは、理由を表示して終わります
    if (p.days.length === 0) return setWarnings([p.comment]);
    if (savePlan(p)) notify("🎲 見本レシピで献立を作りました（お試し）");
  }

  const nextMissing = next ? missingForRecipe(next, data.items) : [];

  return (
    <>
      <FlowSteps current="decide" />
      <header className="page-header">
        <div>
          <h1>ごはんを決める</h1>
          <p className="page-sub">
            {builderOpen ? "期限が近い食材から、数日かけて使い切る献立を決めます" : plan?.source === "trial" ? "お試し（見本レシピ）の献立" : "Claudeが考えた献立"}
          </p>
        </div>
        {plan && next && !showBuilder && (
          <button className="secondary small-btn" onClick={() => setShowBuilder(true)}>
            作り直す
          </button>
        )}
        {plan && next && showBuilder && (
          <button className="ghost small-btn" onClick={() => setShowBuilder(false)}>
            戻る
          </button>
        )}
      </header>
      <Disclaimer />

      {warnings.length > 0 && (
        <div className="notice">
          {warnings.map((w, i) => (
            <p key={i} className="small" style={{ margin: 2 }}>
              ・{w}
            </p>
          ))}
        </div>
      )}

      {!builderOpen && plan && next && (
        <>
          <PlanView plan={plan} items={data.items} onShop={goShopping} onRemake={() => setShowBuilder(true)} />
          {/* 次へ：足りない物があれば買い物へ。なければ作る画面へ */}
          <NextBar
            actions={
              nextMissing.length > 0
                ? [
                    { label: "買わずに作る", href: cookHref(next.id), secondary: true },
                    { label: "🛒 足りない物を買う", onClick: () => goShopping(nextMissing, next) },
                  ]
                : [{ label: `🍳「${next.name}」を作る`, href: cookHref(next.id) }]
            }
          />
        </>
      )}

      {builderOpen && (
        <>
          {plan && !next && allRecipes(plan).length > 0 && (
            <div className="notice info">今の献立はすべて作り終えました。おつかれさまでした！次の献立を決めましょう。</div>
          )}
          {data.items.length === 0 && (
            <div className="notice info">
              冷蔵庫がからっぽです。<Link href="/add">食材を入れる</Link>と、期限が近い物を優先した献立になります（このままでも、買い物する前提で決められます）。
            </div>
          )}

          <div className="card">
            <div className="option-row">
              <p>何日分？</p>
              <div className="chips">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className={`chip ${days === n ? "on" : ""}`} onClick={() => setDays(n)} aria-pressed={days === n}>
                    {n}日
                  </button>
                ))}
              </div>
            </div>
            <div className="option-row">
              <p>1日に何品？</p>
              <div className="chips">
                {[1, 2].map((n) => (
                  <button key={n} className={`chip ${perDay === n ? "on" : ""}`} onClick={() => setPerDay(n)} aria-pressed={perDay === n}>
                    {n === 1 ? "1品" : "2品まで"}
                  </button>
                ))}
              </div>
            </div>
            <div className="option-row" style={{ marginBottom: 0 }}>
              <p>買い物は？</p>
              <div className="chips wrap-ok">
                <button className={`chip ${allowShopping ? "on" : ""}`} onClick={() => setAllowShopping(true)} aria-pressed={allowShopping}>
                  🛒 してもいい
                </button>
                <button className={`chip ${!allowShopping ? "on" : ""}`} onClick={() => setAllowShopping(false)} aria-pressed={!allowShopping}>
                  🏠 家にある物だけ
                </button>
              </div>
            </div>
          </div>

          {plan && next && <p className="small lack">新しい献立を決めると、今の献立と置き換わります。</p>}

          {/* 主役：Claudeに相談 */}
          <section className="claude-main" aria-labelledby="claude-title">
            <h2 id="claude-title">✨ Claudeに相談する</h2>
            <p className="small" style={{ marginTop: 0 }}>
              冷蔵庫の中身・期限・苦手な物をまとめた依頼文をコピーして、Claudeアプリで献立を考えてもらいます（追加料金なし）。
            </p>
            <div className="field" style={{ marginTop: 0 }}>
              <label htmlFor="opt-extra">ほかの希望（なくてもOK）</label>
              <input id="opt-extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例：電子レンジ中心で／15分以内" />
            </div>
            <ClaudeBridge
              nextBar
              getPrompt={() => buildRecipePrompt(data, today, { days, perDay, allowShopping, extra })}
              onPaste={(text) => {
                const r = parsePlanResponse(text, today);
                if (!r.ok) return { ok: false, error: r.error, hint: r.hint };
                const saved = savePlan(tagPlanServings(r.value, activeServings(data.settings)), r.warnings);
                if (saved) notify("✨ Claudeの献立を読み取りました");
                return saved
                  ? { ok: true }
                  : { ok: false, error: "苦手・アレルギーの食材を除くと、使えるレシピが残りませんでした。", hint: "依頼文をもう一度送ってみてください。" };
              }}
            />
          </section>

          {/* 脇役：お試し（見本レシピ） */}
          <button className="ghost trial-link" onClick={makeTrial}>
            🎲 お試し：Claudeを使わず、見本レシピ{SAMPLE_RECIPES.length}品から作る
          </button>
          <p className="muted small" style={{ textAlign: "center", marginTop: 0 }}>
            お試しは、アプリに入っている見本のレシピだけで組み立てます。
          </p>
        </>
      )}
    </>
  );
}
