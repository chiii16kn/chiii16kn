"use client";
// ============================================================
// 「作った」を押したときの2段階の画面です。
//   段階1：使う量の確認（レシピの量が入っているので、違えば直す）→ 在庫から引く
//   段階2：余りの整理（残りの量を直す／冷凍したなどのメモ／使い切った物を外す）
// ============================================================

import { useState } from "react";
import { Sheet } from "./Sheet";
import { useStore } from "./StoreProvider";
import { fmtAmount } from "./PlanView";
import { applyCook, applyTidy, draftUsages, type TidyEdit } from "@/lib/cook";
import { leftoverDish } from "@/lib/inventory";
import { foodEmoji } from "@/lib/foodEmoji";
import type { Recipe } from "@/lib/types";

export function CookFlow({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const { data, update, today, notify } = useStore();
  // 最初に開いたときの在庫で下書きを作ります（入力中に在庫が変わっても下書きが崩れないように）
  const [drafts] = useState(() => draftUsages(recipe, data.items, today));
  const [rows, setRows] = useState(() =>
    drafts.map((d) => ({ itemId: d.itemId, amount: d.amount === null ? "" : String(d.amount) })),
  );
  const [touched, setTouched] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ---------- 段階2：余りの整理 ----------
  if (touched) {
    return <TidyStep itemIds={touched} recipeName={recipe.name} onClose={onClose} />;
  }

  // ---------- 段階1：使う量の確認 ----------
  function confirm() {
    const parsed = rows.map((r) => ({ itemId: r.itemId, amount: r.amount.trim() === "" ? null : Number(r.amount) }));
    const bad = parsed.findIndex((p) => p.itemId !== null && (p.amount === null || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) {
      return setError(`「${drafts[bad].ingredient.name}」の使った量を入れてください（使わなかったら 0）`);
    }
    setError(null);
    // 先に結果を計算しておき、同じ結果でデータを書き換えます（整理する食材を画面にも使うため）
    const before = data;
    const result = applyCook(data, recipe, parsed, today);
    update(() => result.data);
    const usedUp = result.usedUp.length ? `（${result.usedUp.join("・")}は使い切りました♻️）` : "";
    // 押し間違えたときのために、数秒間は「取り消す」で作る前に戻せます
    notify(`🎉「${recipe.name}」を作りました！${usedUp}`, () => {
      update(() => before);
      onClose();
    });
    // 残りの整理（と、作りすぎた分の作り置き）へ進みます
    setTouched(result.touchedIds);
  }

  return (
    <Sheet title={`${recipe.name}を作った`} onClose={onClose}>
      <p className="small">使った量を確認してください。レシピの量を入れてあります。違っていたら直してください。</p>
      {drafts.length === 0 && <p className="muted">在庫から引く材料はありません（調味料だけのレシピです）。</p>}
      {drafts.map((d, i) => (
        <div className="card" key={i}>
          <div className="card-row">
            <strong>{d.ingredient.name}</strong>
            <span className="muted small">レシピ：{fmtAmount(d.ingredient.amount, d.ingredient.unit)}</span>
          </div>
          {d.candidates.length === 0 ? (
            <p className="small muted">{d.hint}</p>
          ) : (
            <>
              {d.candidates.length > 1 && (
                <select
                  aria-label="引く在庫"
                  value={rows[i].itemId ?? ""}
                  onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, itemId: e.target.value || null } : r)))}
                >
                  {d.candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（{fmtAmount(c.amount, c.unit)}・{c.purchasedOn}に購入）
                    </option>
                  ))}
                  <option value="">在庫から引かない</option>
                </select>
              )}
              <div className="grid2" style={{ alignItems: "end", marginTop: 6 }}>
                <div>
                  <label htmlFor={`use-${i}`}>
                    使った量（{d.candidates.find((c) => c.id === rows[i].itemId)?.unit ?? d.candidates[0].unit}）
                  </label>
                  <input
                    id={`use-${i}`}
                    inputMode="decimal"
                    value={rows[i].amount}
                    disabled={rows[i].itemId === null}
                    onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))}
                  />
                </div>
                <span className="muted small">
                  在庫：{d.candidates.find((c) => c.id === rows[i].itemId)?.amount ?? "-"}
                  {d.candidates.find((c) => c.id === rows[i].itemId)?.unit ?? ""}
                </span>
              </div>
              {d.hint && <p className="small lack">{d.hint}</p>}
            </>
          )}
        </div>
      ))}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="full" onClick={confirm}>
        この量を在庫から引く
      </button>
    </Sheet>
  );
}

/** 段階2：余りの整理 */
function TidyStep({ itemIds, recipeName, onClose }: { itemIds: string[]; recipeName: string; onClose: () => void }) {
  const { data, update, today, notify } = useStore();
  const [leftover, setLeftover] = useState(0);
  const items = data.items.filter((x) => itemIds.includes(x.id));
  const [edits, setEdits] = useState<(Omit<TidyEdit, "amount"> & { amount: string; name: string; unit: string })[]>(() =>
    items.map((x) => ({ itemId: x.id, name: x.name, unit: x.unit, amount: String(x.amount), memo: x.memo, status: "keep" as const })),
  );
  const [error, setError] = useState<string | null>(null);

  function save() {
    const parsed: TidyEdit[] = edits.map((e) => ({ itemId: e.itemId, amount: Number(e.amount), memo: e.memo, status: e.status }));
    const bad = parsed.findIndex((p, i) => p.status === "keep" && (edits[i].amount.trim() === "" || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) return setError(`「${edits[bad].name}」の残りの量を数で入れてください`);
    update((d) => ({ ...d, ...applyTidy(d, parsed, today) }));
    const removed = parsed.filter((p) => p.status !== "keep" || p.amount <= 0).length;
    notify(removed ? `余りを整理しました（${removed}件を冷蔵庫から外しました）` : "余りを整理しました");
    onClose();
  }

  const set = (i: number, patch: Partial<(typeof edits)[number]>) => setEdits(edits.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const STATUS = [
    { v: "keep", label: "まだある" },
    { v: "used", label: "使い切った" },
    { v: "wasted", label: "捨てた" },
  ] as const;

  /** 作りすぎた料理を「作り置き」として冷蔵庫に入れます（期限の目安は2日） */
  function keepLeftover(n: number) {
    const item = leftoverDish(recipeName, n, today);
    update((d) => ({ ...d, items: [...d.items, item] }));
    setLeftover(n);
    notify(`🍱「${recipeName}」の残り ${n}食分を冷蔵庫に入れました（2日以内に）`, () => {
      update((d) => ({ ...d, items: d.items.filter((x) => x.id !== item.id) }));
      setLeftover(0);
    });
  }

  const leftoverBox = (
    <div className="card leftover">
      <strong>🍱 作りすぎて残った？</strong>
      {leftover > 0 ? (
        <p className="small" style={{ margin: "6px 0 0" }}>
          {leftover}食分を「作り置き」として冷蔵庫に入れました。冷蔵庫の「早めに使う」に出ます。
        </p>
      ) : (
        <div className="chips" style={{ marginTop: 8 }}>
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" className="chip small-btn" onClick={() => keepLeftover(n)}>
              {n}食分 残った
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // 整理する食材がない（全部使い切った・量の分からない物だけ）ときは、作り置きだけ聞きます
  if (edits.length === 0) {
    return (
      <Sheet title="おつかれさまでした！" onClose={onClose}>
        <p className="small">使った食材は冷蔵庫から引きました。</p>
        {leftoverBox}
        <button className="full" onClick={onClose}>
          閉じる
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="残りはどうなった？" onClose={onClose}>
      <p className="small">使った分を冷蔵庫から引きました。残りを確かめてください。冷凍した物は「冷凍した」を押すと、期限の目安が延びます。</p>
      {leftoverBox}
      {edits.map((e, i) => (
        <div className="card" key={e.itemId}>
          <div className="card-row">
            <strong>
              {foodEmoji(e.name)} {e.name}
            </strong>
          </div>
          <div className="segmented" role="group" aria-label={`${e.name}の残り`}>
            {STATUS.map((s) => (
              <button key={s.v} type="button" className={e.status === s.v ? "on" : ""} aria-pressed={e.status === s.v} onClick={() => set(i, { status: s.v })}>
                {s.label}
              </button>
            ))}
          </div>
          {e.status === "keep" && (
            <>
              <div className="grid2" style={{ marginTop: 8 }}>
                <div>
                  <label htmlFor={`left-${i}`}>残りの量（{e.unit}）</label>
                  <input id={`left-${i}`} inputMode="decimal" value={e.amount} onChange={(ev) => set(i, { amount: ev.target.value })} />
                </div>
                <div>
                  <label htmlFor={`memo-${i}`}>メモ</label>
                  <input id={`memo-${i}`} value={e.memo} onChange={(ev) => set(i, { memo: ev.target.value })} />
                </div>
              </div>
              <div className="chips" style={{ marginTop: 6 }}>
                {["冷凍した", "切った残り", "開封した"].map((m) => (
                  <button key={m} type="button" className={`chip small-btn ${e.memo === m ? "on" : ""}`} onClick={() => set(i, { memo: m })}>
                    {m === "冷凍した" ? "🧊 " : ""}
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ))}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button onClick={save}>保存する</button>
        <button className="secondary" onClick={onClose}>
          このままにする
        </button>
      </div>
    </Sheet>
  );
}
