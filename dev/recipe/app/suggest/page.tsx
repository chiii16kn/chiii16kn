"use client";
// ============================================================
// 「提案」画面です。
// ・お試しモード：アプリの見本レシピから、数日分の献立を組み立てます（Claude不要）
// ・Claudeに相談：依頼文をコピー → Claudeアプリ → 返答を貼り付け で献立を作ります
// 作った献立は端末に保存され、「作った」ボタンで在庫から引けます。
// ============================================================

import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/components/StoreProvider";
import { PlanView } from "@/components/PlanView";
import { CookFlow } from "@/components/CookFlow";
import { ClaudeBridge } from "@/components/ClaudeBridge";
import { Disclaimer } from "@/components/Disclaimer";
import { PageHeader } from "@/components/PageHeader";
import { buildTrialPlan } from "@/lib/trialPlan";
import { buildRecipePrompt } from "@/lib/prompts";
import { parsePlanResponse } from "@/lib/planParse";
import { mergeShopping, nextRecipe, removeAvoided, type Missing } from "@/lib/planUtils";
import { newId } from "@/lib/ids";
import type { Plan, Recipe } from "@/lib/types";

type Mode = "trial" | "claude";

export default function SuggestPage() {
  const { data, update, ready, today, notify } = useStore();
  const [mode, setMode] = useState<Mode>("trial");
  const [days, setDays] = useState(3);
  const [perDay, setPerDay] = useState(1);
  const [allowShopping, setAllowShopping] = useState(true);
  const [extra, setExtra] = useState("");
  const [showBuilder, setShowBuilder] = useState(false);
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
    notify(`買い物リストに ${adds.length} 件入れました`);
  }

  const unfinished = plan ? nextRecipe(plan) !== null : false;

  return (
    <>
      <PageHeader
        icon="🍳"
        title="レシピ提案"
        sub={plan && !showBuilder ? (plan.source === "trial" ? "お試しモードの献立" : "Claudeが考えた献立") : "期限が近い食材から使い切る献立を作ります"}
        right={
          plan && !showBuilder ? (
            <button className="secondary small-btn" onClick={() => setShowBuilder(true)}>
              新しく提案
            </button>
          ) : undefined
        }
      />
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

      {plan && !showBuilder && (
        <>
          <PlanView plan={plan} items={data.items} onCook={setCooking} onAddShopping={addShopping} />
        </>
      )}

      {builderOpen && (
        <>
          {plan && (
            <div className="card-row">
              <h2>新しい献立を作る</h2>
              <button className="ghost small-btn" onClick={() => setShowBuilder(false)}>
                今の献立に戻る
              </button>
            </div>
          )}
          {data.items.length === 0 && (
            <div className="notice info">
              在庫がまだありません。<Link href="/add">食材を追加</Link>すると、期限の近い物を優先した提案になります（このままでも、買い足す前提で提案できます）。
            </div>
          )}

          <div className="card">
            <div className="grid2">
              <div>
                <label htmlFor="opt-days">何日分</label>
                <select id="opt-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}日分
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="opt-per">1日の品数</label>
                <select id="opt-per" value={perDay} onChange={(e) => setPerDay(Number(e.target.value))}>
                  <option value={1}>1品</option>
                  <option value={2}>2品まで</option>
                </select>
              </div>
            </div>
            <label className="check" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={allowShopping} onChange={(e) => setAllowShopping(e.target.checked)} />
              買い足しOK（オフにすると在庫だけで作れる物）
            </label>
          </div>

          <div className="segmented" role="tablist">
            <button className={mode === "trial" ? "on" : ""} onClick={() => setMode("trial")} role="tab" aria-selected={mode === "trial"}>
              お試しモード
            </button>
            <button className={mode === "claude" ? "on" : ""} onClick={() => setMode("claude")} role="tab" aria-selected={mode === "claude"}>
              Claudeに相談
            </button>
          </div>

          {mode === "trial" ? (
            <div className="card">
              <p className="small">
                アプリに入っている見本のレシピ（18品）から、期限の近い食材を優先して献立を組みます。Claudeを使わずに流れを試せます。
              </p>
              {unfinished && <p className="small lack">今の献立は、新しい提案に置き換わります。</p>}
              <button
                className="full"
                onClick={() => {
                  const p = buildTrialPlan(data, today, { days, perDay, allowShopping });
                  // 条件に合うレシピがなかったときは、理由を表示して終わります
                  if (p.days.length === 0) return setWarnings([p.comment]);
                  if (savePlan(p)) notify("お試しの献立を作りました");
                }}
              >
                お試しで提案を作る
              </button>
            </div>
          ) : (
            <div className="card">
              <div className="field">
                <label htmlFor="opt-extra">その他の希望（任意）</label>
                <input id="opt-extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例：電子レンジ中心で／15分以内" />
              </div>
              {unfinished && <p className="small lack">読み取ると、今の献立は新しい提案に置き換わります。</p>}
              <ClaudeBridge
                getPrompt={() => buildRecipePrompt(data, today, { days, perDay, allowShopping, extra })}
                onPaste={(text) => {
                  const r = parsePlanResponse(text, today);
                  if (!r.ok) return { ok: false, error: r.error, hint: r.hint };
                  const saved = savePlan(r.value, r.warnings);
                  if (saved) notify("Claudeの提案を読み取りました");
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
