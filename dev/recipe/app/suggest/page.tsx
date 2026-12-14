"use client";
// ============================================================
// 「献立」画面です。
// ・献立があるとき：次に作るごはん、日ごとのレシピを表示（「作った」で在庫から引く）
// ・献立を作るとき：
//     何日分・1日の品数・買い物するか を大きなボタンで選び、
//     「お試しで作る」（アプリの見本レシピ・すぐできる）か
//     「Claudeに相談」（コピー → Claudeアプリ → 貼り付け）を選びます。
// ============================================================

import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/components/StoreProvider";
import { PlanView } from "@/components/PlanView";
import { CookFlow } from "@/components/CookFlow";
import { ClaudeBridge } from "@/components/ClaudeBridge";
import { Disclaimer } from "@/components/Disclaimer";
import { buildTrialPlan } from "@/lib/trialPlan";
import { SAMPLE_RECIPES } from "@/lib/sampleRecipes";
import { buildRecipePrompt } from "@/lib/prompts";
import { parsePlanResponse } from "@/lib/planParse";
import { servingsOf, tagPlanServings } from "@/lib/servings";
import { allRecipes, mergeShopping, nextRecipe, removeAvoided, type Missing } from "@/lib/planUtils";
import { baseId } from "@/lib/myRecipes";
import { newId } from "@/lib/ids";
import type { Plan, Recipe } from "@/lib/types";

export default function SuggestPage() {
  const { data, update, ready, today, notify } = useStore();
  const [days, setDays] = useState(3);
  const [perDay, setPerDay] = useState(1);
  const [allowShopping, setAllowShopping] = useState(true);
  const [extra, setExtra] = useState("");
  const [showBuilder, setShowBuilder] = useState(false);
  const [claudeOpen, setClaudeOpen] = useState(false);
  const [cooking, setCooking] = useState<Recipe | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const plan = data.plan;
  const builderOpen = showBuilder || !plan;

  /** 新しい献立を保存します。苦手な食材を含むレシピは外します */
  function savePlan(p: Plan, extraWarnings: string[] = []) {
    const { plan: cleaned, removed } = removeAvoided(p, data.settings);
    const w = [...extraWarnings, ...removed.map((r) => `苦手・アレルギーの食材を含むため外しました：${r}`)];
    if (cleaned.days.length === 0) {
      setWarnings(w);
      notify("使えるレシピが残りませんでした。条件を変えてもう一度お試しください");
      return false;
    }
    update((d) => ({ ...d, plan: cleaned }));
    setWarnings(w);
    setShowBuilder(false);
    setClaudeOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  }

  function addShopping(list: Missing[], forRecipe: string) {
    const adds = list.map((m) => ({
      id: newId(),
      name: m.name,
      amount: m.amount > 0 ? m.amount : null,
      unit: m.unit,
      forRecipe: m.forRecipe ?? forRecipe,
      checked: false,
    }));
    update((d) => ({ ...d, shopping: mergeShopping(d.shopping, adds) }));
    notify(`🛒 買い物リストに ${adds.length} 件入れました`);
  }

  const unfinished = plan ? nextRecipe(plan) !== null : false;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>献立</h1>
          <p className="page-sub">{builderOpen ? "期限が近い食材から使い切ります" : plan?.source === "trial" ? "お試しで作った献立" : "Claudeが考えた献立"}</p>
        </div>
        {plan && !showBuilder && (
          <button className="secondary small-btn" onClick={() => setShowBuilder(true)}>
            作り直す
          </button>
        )}
        {plan && showBuilder && (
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

      {plan && !showBuilder && <PlanView plan={plan} items={data.items} onCook={setCooking} onAddShopping={addShopping} />}

      {builderOpen && (
        <>
          {data.items.length === 0 && (
            <div className="notice info">
              冷蔵庫がからっぽです。<Link href="/add">食材を入れる</Link>と、期限が近い物を優先した献立になります（このままでも、買い物する前提で作れます）。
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
              <div className="chips">
                <button className={`chip ${allowShopping ? "on" : ""}`} onClick={() => setAllowShopping(true)} aria-pressed={allowShopping}>
                  🛒 してもいい
                </button>
                <button className={`chip ${!allowShopping ? "on" : ""}`} onClick={() => setAllowShopping(false)} aria-pressed={!allowShopping}>
                  🏠 家にある物だけ
                </button>
              </div>
            </div>
          </div>

          {unfinished && <p className="small lack">作ると、今の献立は新しい献立に置き換わります。</p>}

          <button
            className="choice peach"
            onClick={() => {
              // 作り直すときは、前の献立のレシピを出にくくして、別の組み合わせを提案します
              const avoid = plan ? allRecipes(plan).map((r) => baseId(r.id)) : [];
              const p = buildTrialPlan(data, today, { days, perDay, allowShopping, avoid });
              // 条件に合うレシピがなかったときは、理由を表示して終わります
              if (p.days.length === 0) return setWarnings([p.comment]);
              if (savePlan(p)) notify("🎲 献立を作りました");
            }}
          >
            <span className="choice-emoji" aria-hidden>
              🎲
            </span>
            <span>
              <strong>お試しで作る</strong>
              <span className="sub">見本レシピ{SAMPLE_RECIPES.length}品{data.saved.length ? `＋レシピ帳${data.saved.length}品` : ""}から、期限が近い食材を先に使う献立をすぐ作ります</span>
            </span>
          </button>

          <button className="choice sky" onClick={() => setClaudeOpen((o) => !o)} aria-expanded={claudeOpen}>
            <span className="choice-emoji" aria-hidden>
              ✨
            </span>
            <span>
              <strong>Claudeに相談する</strong>
              <span className="sub">コピー → Claudeアプリ → 貼り付け で、もっと色々な献立に</span>
            </span>
          </button>

          {claudeOpen && (
            <div className="card">
              <div className="field" style={{ marginTop: 0 }}>
                <label htmlFor="opt-extra">ほかの希望（なくてもOK）</label>
                <input id="opt-extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例：電子レンジ中心で／15分以内" />
              </div>
              <ClaudeBridge
                getPrompt={() => buildRecipePrompt(data, today, { days, perDay, allowShopping, extra })}
                onPaste={(text) => {
                  const r = parsePlanResponse(text, today);
                  if (!r.ok) return { ok: false, error: r.error, hint: r.hint };
                  const saved = savePlan(tagPlanServings(r.value, servingsOf(data.settings)), r.warnings);
                  if (saved) notify("✨ Claudeの献立を読み取りました");
                  return saved
                    ? { ok: true }
                    : { ok: false, error: "苦手・アレルギーの食材を除くと、使えるレシピが残りませんでした。", hint: "依頼文をもう一度送ってみてください。" };
                }}
              />
            </div>
          )}
        </>
      )}

      {cooking && <CookFlow recipe={cooking} onClose={() => setCooking(null)} />}
    </>
  );
}
