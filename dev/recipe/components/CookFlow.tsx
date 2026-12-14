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
    return <TidyStep itemIds={touched} onClose={onClose} />;
  }

  // ---------- 段階1：使う量の確認 ----------
  function confirm() {
    const parsed = rows.map((r) => ({ itemId: r.itemId, amount: r.amount.trim() === "" ? null : Number(r.amount) }));
    const bad = parsed.findIndex((p) => p.itemId !== null && (p.amount === null || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) {
      return setError(`「${drafts[bad].ingredient.name}」の使った量を入れてください（使わなかったら 0）`);
    }
    setError(null);
    update((d) => applyCook(d, recipe, parsed, today).data);
    // 在庫から引いた食材（余りの整理で表示する物）
    const ids = [...new Set(parsed.filter((p) => p.itemId && p.amount && p.amount > 0).map((p) => p.itemId as string))];
    notify(`「${recipe.name}」を作りました。在庫から引きました`);
    if (ids.length === 0) onClose();
    else setTouched(ids);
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
                      {c.name}（{c.amount}
                      {c.unit}・{c.purchasedOn}に購入）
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
function TidyStep({ itemIds, onClose }: { itemIds: string[]; onClose: () => void }) {
  const { data, update, today, notify } = useStore();
  const items = data.items.filter((x) => itemIds.includes(x.id));
  const [edits, setEdits] = useState<(Omit<TidyEdit, "amount"> & { amount: string; name: string; unit: string })[]>(() =>
    items.map((x) => ({ itemId: x.id, name: x.name, unit: x.unit, amount: String(x.amount), memo: x.memo, remove: x.amount <= 0 })),
  );
  const [error, setError] = useState<string | null>(null);

  function save() {
    const parsed: TidyEdit[] = edits.map((e) => ({ itemId: e.itemId, amount: Number(e.amount), memo: e.memo, remove: e.remove }));
    const bad = parsed.findIndex((p, i) => !p.remove && (edits[i].amount.trim() === "" || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) return setError(`「${edits[bad].name}」の残りの量を数で入れてください`);
    update((d) => ({ ...d, items: applyTidy(d.items, parsed, today) }));
    const removed = parsed.filter((p) => p.remove || p.amount <= 0).length;
    notify(removed ? `余りを整理しました（${removed}件を在庫から外しました）` : "余りを整理しました");
    onClose();
  }

  const set = (i: number, patch: Partial<(typeof edits)[number]>) => setEdits(edits.map((e, j) => (j === i ? { ...e, ...patch } : e)));

  return (
    <Sheet title="余りを整理" onClose={onClose}>
      <p className="small">
        使った分を在庫から引きました。残りを確かめて、必要なら直してください。冷凍した物はメモを付けると、期限の目安が延びます。
      </p>
      {edits.map((e, i) => (
        <div className="card" key={e.itemId} style={e.remove ? { opacity: 0.6 } : undefined}>
          <div className="card-row">
            <strong>{e.name}</strong>
            <label className="check" style={{ fontSize: "0.9rem" }}>
              <input type="checkbox" checked={e.remove} onChange={(ev) => set(i, { remove: ev.target.checked })} />
              使い切った・捨てた
            </label>
          </div>
          {!e.remove && (
            <>
              <div className="grid2">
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
                  <button key={m} type="button" className="chip small-btn" onClick={() => set(i, { memo: m })}>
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
        <button onClick={save}>整理を保存</button>
        <button className="secondary" onClick={onClose}>
          このままにする
        </button>
      </div>
    </Sheet>
  );
}
