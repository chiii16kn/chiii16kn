"use client";
// ============================================================
// 食材の入力欄です。「追加」と「編集」の両方で使い回します。
// 食材名を入れると、日持ちの日数・よく買う量・単位が自動で入ります（あとから直せます）。
// 入力中に、期限の目安がどうなるかをその場で表示します。
// ============================================================

import { useState } from "react";
import { FOOD_TABLE, UNITS, findFood } from "@/lib/foodData";
import { autoBaseDays, computeExpiry } from "@/lib/shelfLife";
import { validateItemInput } from "@/lib/inventory";
import { diffDays, formatShort, isDateString } from "@/lib/dates";
import { urgencyLabel } from "@/lib/priority";
import type { Ingredient } from "@/lib/types";

export interface ItemFormValues {
  name: string;
  amount: number;
  unit: string;
  count: number | null;
  purchasedOn: string;
  memo: string;
  baseDays: number;
  baseDaysSource: Ingredient["baseDaysSource"];
  expiryManual: string | null;
}

interface Props {
  initial?: Ingredient;
  /** 新しく入れるときに、最初から入れておく食材名（食材の一覧で見つからなかった名前など） */
  initialName?: string;
  today: string;
  submitLabel: string;
  onSubmit: (values: ItemFormValues) => void;
  onDelete?: () => void;
}

export function ItemForm({ initial, initialName, today, submitLabel, onSubmit, onDelete }: Props) {
  // 名前が最初から決まっているときは、食材表から量・単位・日数も入れておきます
  const seedFood = !initial && initialName ? findFood(initialName) : null;
  const seedDays = !initial && initialName ? autoBaseDays(initialName) : null;
  // 数の入力欄は、途中で空にできるように文字列で持ちます
  const [name, setName] = useState(initial?.name ?? initialName ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : seedFood ? String(seedFood.amount) : "");
  const [unit, setUnit] = useState(initial?.unit ?? seedFood?.unit ?? "個");
  const [count, setCount] = useState(initial?.count != null ? String(initial.count) : "");
  const [purchasedOn, setPurchasedOn] = useState(initial?.purchasedOn ?? today);
  const [memo, setMemo] = useState(initial?.memo ?? "");
  const [baseDays, setBaseDays] = useState(String(initial?.baseDays ?? seedDays?.days ?? 3));
  const [daysSource, setDaysSource] = useState<Ingredient["baseDaysSource"]>(initial?.baseDaysSource ?? seedDays?.source ?? "default");
  const [useManualDate, setUseManualDate] = useState(Boolean(initial?.expiryManual));
  const [expiryManual, setExpiryManual] = useState(initial?.expiryManual ?? today);
  // 量と単位を自分で触ったか（触っていなければ、食材名に合わせて自動で入れ直します）
  const [touchedAmount, setTouchedAmount] = useState(Boolean(initial));
  const [error, setError] = useState<string | null>(null);

  function onNameChange(v: string) {
    setName(v);
    // 日数を手で直していなければ、食材表から自動で入れます
    if (daysSource !== "manual") {
      const auto = autoBaseDays(v);
      setBaseDays(String(auto.days));
      setDaysSource(auto.source);
    }
    const food = findFood(v);
    if (food && !touchedAmount) {
      setAmount(String(food.amount));
      setUnit(food.unit);
    }
  }

  // 入力中の内容で、期限の目安を試しに計算して表示します
  const daysNum = Number(baseDays);
  const preview: Ingredient | null =
    name.trim() && isDateString(purchasedOn) && Number.isFinite(daysNum) && baseDays !== ""
      ? {
          id: "preview",
          name,
          amount: Number(amount) || 0,
          unit,
          count: null,
          purchasedOn,
          memo: memo.trim(),
          // 新しく書いたメモは「今日書いた」とみなします
          memoOn: initial && initial.memo === memo.trim() ? initial.memoOn : today,
          baseDays: daysNum,
          baseDaysSource: daysSource,
          expiryManual: useManualDate && isDateString(expiryManual) ? expiryManual : null,
          memoAdvice: initial?.memoAdvice ?? null,
        }
      : null;
  const expiry = preview ? computeExpiry(preview) : null;

  function submit() {
    const amountNum = Number(amount);
    const err = validateItemInput({ name, amount: amount === "" ? NaN : amountNum, unit });
    if (err) return setError(err);
    if (!isDateString(purchasedOn)) return setError("買った日を入れてください");
    if (baseDays === "" || !Number.isFinite(daysNum) || daysNum < 0) return setError("日持ちの日数は0以上の数で入れてください");
    if (useManualDate && !isDateString(expiryManual)) return setError("期限の日付を入れてください");
    const countNum = count === "" ? null : Number(count);
    if (countNum !== null && (!Number.isFinite(countNum) || countNum < 0)) return setError("個数は0以上の数で入れてください");
    setError(null);
    onSubmit({
      name: name.trim(),
      amount: amountNum,
      unit: unit.trim(),
      count: countNum,
      purchasedOn,
      memo: memo.trim(),
      baseDays: Math.round(daysNum),
      baseDaysSource: daysSource,
      expiryManual: useManualDate ? expiryManual : null,
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault(); // ページの再読み込み（フォームの標準の動き）を止めます
        submit();
      }}
    >
      <div className="field">
        <label htmlFor="f-name">食材名</label>
        <input
          id="f-name"
          list="food-names"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="例：玉ねぎ"
          autoComplete="off"
        />
        {/* 入力の候補（食材表の名前）を出します */}
        <datalist id="food-names">
          {FOOD_TABLE.map((f) => (
            <option key={f.name} value={f.name} />
          ))}
        </datalist>
      </div>

      <div className="grid3">
        <div>
          <label htmlFor="f-amount">量</label>
          <input
            id="f-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setTouchedAmount(true);
            }}
            placeholder="例：3"
          />
        </div>
        <div>
          <label htmlFor="f-unit">単位</label>
          <input
            id="f-unit"
            list="unit-list"
            value={unit}
            onChange={(e) => {
              setUnit(e.target.value);
              setTouchedAmount(true);
            }}
          />
          <datalist id="unit-list">
            {UNITS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor="f-count">個数</label>
          <input id="f-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} placeholder="任意" />
        </div>
      </div>

      <div className="grid2">
        <div className="field">
          <label htmlFor="f-date">買った日</label>
          <input id="f-date" type="date" value={purchasedOn} onChange={(e) => setPurchasedOn(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="f-days">日持ち（日）</label>
          <input
            id="f-days"
            inputMode="numeric"
            value={baseDays}
            onChange={(e) => {
              setBaseDays(e.target.value);
              setDaysSource("manual");
            }}
          />
        </div>
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>
        {daysSource === "table" && "日持ちは食材表から自動で入れた最短の目安です。"}
        {daysSource === "default" && "食材表にない食材なので、短めの仮の日数（3日）を入れています。"}
        {daysSource === "manual" && (
          <>
            日持ちは手で入力した日数です。{" "}
            <button
              type="button"
              className="ghost small-btn"
              onClick={() => {
                const auto = autoBaseDays(name);
                setBaseDays(String(auto.days));
                setDaysSource(auto.source);
              }}
            >
              自動に戻す
            </button>
          </>
        )}
      </p>

      <div className="field">
        <label htmlFor="f-memo">一言メモ</label>
        <input id="f-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="例：冷凍した／半分使った" />
        <div className="chips" style={{ marginTop: 6 }}>
          {["冷凍した", "開封した", "切った残り", "茹でた"].map((m) => (
            <button type="button" key={m} className="chip small-btn" onClick={() => setMemo(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>

      <label className="check" style={{ margin: "12px 0 4px" }}>
        <input type="checkbox" checked={useManualDate} onChange={(e) => setUseManualDate(e.target.checked)} />
        期限の日付を自分で決める（パッケージの表示を写すとき）
      </label>
      {useManualDate && (
        <input type="date" value={expiryManual} onChange={(e) => setExpiryManual(e.target.value)} aria-label="期限の日付" />
      )}

      {expiry && (
        <div className="notice info">
          期限の目安：<strong>{formatShort(expiry.date)}</strong>（{urgencyLabel(diffDays(today, expiry.date))}）
          <br />
          <span className="small">{expiry.reason}</span>
          {expiry.needsAdvice && (
            <div className="small">
              このメモは自動では判断できないため、今は通常の目安です。保存後に冷蔵庫の画面から「Claudeに相談」できます。
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <div className="btn-row">
        <button type="submit">{submitLabel}</button>
        {onDelete && (
          <button type="button" className="danger" onClick={onDelete}>
            削除
          </button>
        )}
      </div>
    </form>
  );
}
