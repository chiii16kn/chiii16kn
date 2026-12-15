"use client";
// ============================================================
// 「作った」を押したあとの2つの段階です（流れの ④作る → ⑤整理）。
//   段階1（CookConfirm）：使う量の確認（レシピの量が入っているので、違えば直す）→ 在庫から引く
//   段階2（TidyStep）   ：余りの整理（残りの量を直す／冷凍したなどのメモ／使い切った・捨てた物を外す）
// 「作る」画面（app/cook）の中に表示し、決定ボタンは画面の下の大きな「次へ」ボタンにしています。
// ============================================================

import { useState } from "react";
import { useStore } from "./StoreProvider";
import { NextBar, revealAlert } from "./Flow";
import { Sheet } from "./Sheet";
import { fmtAmount } from "@/lib/amount";
import { applyCook, applyTidy, draftUsages, type TidyEdit } from "@/lib/cook";
import { foodEmoji } from "@/lib/foodEmoji";
import type { Recipe } from "@/lib/types";

/** 段階1：使った量の確認 → 在庫から引く */
export function CookConfirm({
  recipe,
  onCooked,
  onBack,
}: {
  recipe: Recipe;
  /** 在庫から引いたあと。itemIds は余りの整理で確かめる食材 */
  onCooked: (itemIds: string[]) => void;
  /** 「戻る」「取り消す」を押したとき（作る前の画面に戻ります） */
  onBack: () => void;
}) {
  const { data, update, today, notify } = useStore();
  // 最初に開いたときの在庫で下書きを作ります（入力中に在庫が変わっても下書きが崩れないように）
  const [drafts] = useState(() => draftUsages(recipe, data.items, today));
  const [rows, setRows] = useState(() => drafts.map((d) => ({ itemId: d.itemId, amount: d.amount === null ? "" : String(d.amount) })));
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    const parsed = rows.map((r) => ({ itemId: r.itemId, amount: r.amount.trim() === "" ? null : Number(r.amount) }));
    const bad = parsed.findIndex((p) => p.itemId !== null && (p.amount === null || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) {
      setError(`「${drafts[bad].ingredient.name}」の使った量を数で入れてください（使わなかったら 0）`);
      return revealAlert();
    }
    setError(null);
    // 先に結果を計算しておき、同じ結果でデータを書き換えます（整理する食材を次の段階でも使うため）
    const before = data;
    const result = applyCook(data, recipe, parsed, today);
    update(() => result.data);
    const usedUp = result.usedUp.length ? `（${result.usedUp.join("・")}は使い切りました♻️）` : "";
    // 押し間違えたときのために、数秒間は「取り消す」で作る前に戻せます
    notify(`🎉「${recipe.name}」を作りました！${usedUp}`, () => {
      update(() => before);
      onBack();
    });
    onCooked(result.touchedIds);
  }

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>使った量を確かめる</h2>
      <p className="small">レシピの量を入れてあります。実際に使った量と違っていたら直してください。この量を冷蔵庫から引きます。</p>
      {drafts.length === 0 && <p className="muted">冷蔵庫から引く材料はありません（調味料だけのレシピです）。</p>}
      {drafts.map((d, i) => {
        const chosen = d.candidates.find((c) => c.id === rows[i].itemId);
        return (
          <div className="card" key={i}>
            <div className="card-row">
              <strong>
                {foodEmoji(d.ingredient.name)} {d.ingredient.name}
              </strong>
              <span className="muted small">レシピ：{fmtAmount(d.ingredient.amount, d.ingredient.unit)}</span>
            </div>
            {d.candidates.length === 0 ? (
              <p className="small muted">{d.hint}</p>
            ) : (
              <>
                {d.candidates.length > 1 && (
                  <select
                    aria-label={`${d.ingredient.name}をどの在庫から引くか`}
                    value={rows[i].itemId ?? ""}
                    onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, itemId: e.target.value || null } : r)))}
                  >
                    {d.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}（{fmtAmount(c.amount, c.unit)}・{c.purchasedOn}に購入）
                      </option>
                    ))}
                    <option value="">冷蔵庫から引かない</option>
                  </select>
                )}
                <div className="grid2" style={{ alignItems: "end", marginTop: 6 }}>
                  <div>
                    <label htmlFor={`use-${i}`}>使った量（{chosen?.unit ?? d.candidates[0].unit}）</label>
                    <input
                      id={`use-${i}`}
                      inputMode="decimal"
                      value={rows[i].amount}
                      disabled={rows[i].itemId === null}
                      onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))}
                    />
                  </div>
                  <span className="muted small">冷蔵庫：{chosen ? fmtAmount(chosen.amount, chosen.unit) : "-"}</span>
                </div>
                {d.hint && <p className="small lack">{d.hint}</p>}
              </>
            )}
          </div>
        );
      })}
      {error && (
        <p className="error-text" role="alert" data-alert>
          {error}
        </p>
      )}
      <button className="ghost full" onClick={onBack}>
        まだ作っていない（レシピに戻る）
      </button>
      <NextBar actions={[{ label: "この量を冷蔵庫から引く", onClick: confirm }]} />
    </div>
  );
}

/** 段階2：余りの整理 */
export function TidyStep({ itemIds, onDone }: { itemIds: string[]; onDone: () => void }) {
  const { data, update, today, notify } = useStore();
  const [edits, setEdits] = useState<(Omit<TidyEdit, "amount"> & { amount: string; name: string; unit: string })[]>(() =>
    data.items
      .filter((x) => itemIds.includes(x.id) && x.amount > 0)
      .map((x) => ({ itemId: x.id, name: x.name, unit: x.unit, amount: String(x.amount), memo: x.memo, status: "keep" as const })),
  );
  const [error, setError] = useState<string | null>(null);

  function save() {
    const parsed: TidyEdit[] = edits.map((e) => ({ itemId: e.itemId, amount: Number(e.amount), memo: e.memo, status: e.status }));
    const bad = parsed.findIndex((p, i) => p.status === "keep" && (edits[i].amount.trim() === "" || !Number.isFinite(p.amount) || p.amount < 0));
    if (bad >= 0) {
      setError(`「${edits[bad].name}」の残りの量を数で入れてください`);
      return revealAlert();
    }
    update((d) => ({ ...d, ...applyTidy(d, parsed, today) }));
    const removed = parsed.filter((p) => p.status !== "keep" || p.amount <= 0).length;
    notify(removed ? `余りを整理しました（${removed}件を冷蔵庫から外しました）` : "余りを整理しました。残りは次のごはんで使いましょう");
    onDone();
  }

  const set = (i: number, patch: Partial<(typeof edits)[number]>) => setEdits(edits.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const STATUS = [
    { v: "keep", label: "まだある" },
    { v: "used", label: "使い切った" },
    { v: "wasted", label: "捨てた" },
  ] as const;

  // 整理する食材がない（全部使い切った・量の分からない物だけ）とき
  if (edits.length === 0) {
    return (
      <div>
        <h2 style={{ marginTop: 0 }}>おつかれさまでした！</h2>
        <p className="small">使った食材は冷蔵庫から引きました。整理する残りはありません。</p>
        <NextBar actions={[{ label: "🏠 ホームへ（次のごはんへ）", onClick: onDone }]} />
      </div>
    );
  }

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>残りはどうなった？</h2>
      <p className="small">使った分を冷蔵庫から引きました。残りの量を確かめてください。冷凍した物は「冷凍した」を押すと、期限の目安が延びます。</p>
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
        <p className="error-text" role="alert" data-alert>
          {error}
        </p>
      )}
      <NextBar actions={[{ label: "整理して終わる ✓", onClick: save }]} />
    </div>
  );
}

/**
 * 小窓で使う版（隠している「レシピ」画面から使っていた物）。
 * 中身は上の2つの段階と同じです。
 */
export function CookFlow({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const [tidyIds, setTidyIds] = useState<string[] | null>(null);
  return (
    <Sheet title={`${recipe.name}を作った`} onClose={onClose}>
      {tidyIds ? <TidyStep itemIds={tidyIds} onDone={onClose} /> : <CookConfirm recipe={recipe} onCooked={setTidyIds} onBack={onClose} />}
    </Sheet>
  );
}
