"use client";
// ============================================================
// 「冷蔵庫」画面（トップ）です。
// 見やすさのために、次の順で並べています。
//   1. 次にすること（今いちばんやるとよいことを1つだけ）
//   2. 急ぎ具合ごとの件数（色付きのまとめ）
//   3. 食材の一覧：急ぎ具合でグループ分けし、1行ずつ細く表示
// 食材の行をタップすると、「使った分を減らす」「編集」「期限の理由」が出ます。
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { Disclaimer } from "@/components/Disclaimer";
import { PageHeader } from "@/components/PageHeader";
import { Sheet } from "@/components/Sheet";
import { ItemForm } from "@/components/ItemForm";
import { prioritize, urgencyOf, type PrioritizedItem, type Urgency } from "@/lib/priority";
import { removeItem, roundAmount, subtract, updateItem } from "@/lib/inventory";
import { formatShort } from "@/lib/dates";
import { nextRecipe } from "@/lib/planUtils";
import type { Ingredient } from "@/lib/types";

/** グループの見出しと説明。上から順に表示します */
const GROUPS: { key: Urgency; label: string; note: string }[] = [
  { key: "over", label: "目安を過ぎた", note: "食べる前に、見た目・においをよく確かめてください" },
  { key: "today", label: "今日まで", note: "今日のうちに使いましょう" },
  { key: "soon", label: "2日以内", note: "近いうちに使いましょう" },
  { key: "ok", label: "まだ余裕あり", note: "" },
];

export default function FridgePage() {
  const { data, update, ready, today, notify } = useStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!ready) return <p className="muted">読み込み中…</p>;

  const list = prioritize(data.items, today);
  const selected = list.find((p) => p.item.id === selectedId) ?? null;
  const needAdvice = list.filter((p) => p.expiry.needsAdvice).length;
  const counts = Object.fromEntries(GROUPS.map((g) => [g.key, list.filter((p) => urgencyOf(p.daysLeft) === g.key).length])) as Record<Urgency, number>;

  /** 削除して、数秒間は「取り消す」で元に戻せるようにします */
  function remove(item: Ingredient, message: string) {
    update((d) => ({ ...d, items: removeItem(d.items, item.id) }));
    notify(message, () => update((d) => ({ ...d, items: [...d.items, item] })));
  }

  return (
    <>
      <PageHeader icon="🧊" title="冷蔵庫" sub="期限の目安が近い順に並んでいます" />
      <NextAction />
      <Disclaimer />

      {list.length > 0 && (
        <>
          {/* 急ぎ具合ごとの件数 */}
          <div className="summary" aria-label="急ぎ具合ごとの件数">
            {GROUPS.map((g) => (
              <div key={g.key} className={`summary-tile ${g.key} ${counts[g.key] === 0 ? "zero" : ""}`}>
                <span className="summary-num">{counts[g.key]}</span>
                <span className="summary-label">{g.label}</span>
              </div>
            ))}
          </div>

          {needAdvice > 0 && (
            <Link className="inline-notice" href="/memo">
              📝 自動で判断できないメモが {needAdvice} 件あります <span className="go">Claudeに相談 ›</span>
            </Link>
          )}

          <p className="muted small" style={{ margin: "12px 0 0" }}>
            食材をタップすると「使った」「編集」ができます
          </p>
          {GROUPS.map((g) => {
            const rows = list.filter((p) => urgencyOf(p.daysLeft) === g.key);
            if (rows.length === 0) return null;
            return (
              <section key={g.key}>
                <h2 className={`group-head ${g.key}`}>
                  {g.label}
                  <span className="group-count">{rows.length}件</span>
                </h2>
                {g.note && <p className="group-note">{g.note}</p>}
                <ul className="item-list">
                  {rows.map((p) => (
                    <ItemRow key={p.item.id} p={p} onClick={() => setSelectedId(p.item.id)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}

      {selected && (
        <ItemSheet
          p={selected}
          today={today}
          onClose={() => setSelectedId(null)}
          onSave={(item, v) => {
            update((d) => ({ ...d, items: updateItem(d.items, item.id, v, today) }));
            setSelectedId(null);
            notify(`「${v.name}」を保存しました`);
          }}
          onDelete={(item) => {
            setSelectedId(null);
            remove(item, `「${item.name}」を削除しました`);
          }}
          onUse={(item, used) => {
            const after = subtract(item, used);
            setSelectedId(null);
            if (after.amount <= 0) {
              remove(item, `「${item.name}」を使い切りました`);
            } else {
              update((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? after : x)) }));
              notify(`「${item.name}」を ${used}${item.unit} 減らしました（残り ${after.amount}${after.unit}）`, () =>
                update((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? item : x)) })),
              );
            }
          }}
        />
      )}
    </>
  );
}

/** 今いちばんやるとよいことを1つだけ、大きく出します */
function NextAction() {
  const { data, today } = useStore();
  const urgent = prioritize(data.items, today).filter((p) => p.daysLeft <= 2).length;
  const next = data.plan ? nextRecipe(data.plan) : null;

  let title: string;
  let text: string;
  let href: string;
  let button: string;
  if (data.items.length === 0) {
    title = "まずは食材を登録しましょう";
    text = "よく買う食材は、タップ1回で追加できます。";
    href = "/add";
    button = "➕ 食材を追加";
  } else if (next) {
    title = `次に作る：${next.name}`;
    text = "作ったら「作った」を押すと、使った分が在庫から引かれます。";
    href = "/suggest";
    button = "🍳 レシピを見る";
  } else {
    title = urgent > 0 ? `期限が近い食材が ${urgent} 件あります` : "献立を考えましょう";
    text = "期限が近い物から使い切れる、数日分の献立を提案します。";
    href = "/suggest";
    button = "🍳 レシピを提案してもらう";
  }
  return (
    <div className="next-action">
      <p className="next-label">次にすること</p>
      <p className="next-title">{title}</p>
      <p className="next-text">{text}</p>
      <Link className="btn full" href={href}>
        {button}
      </Link>
    </div>
  );
}

/** 残り日数の短い表示（行の右側の札） */
function daysText(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft}日過ぎ`;
  if (daysLeft === 0) return "今日";
  return `あと${daysLeft}日`;
}

/** 食材1行分。タップすると詳しい操作が開きます */
function ItemRow({ p, onClick }: { p: PrioritizedItem; onClick: () => void }) {
  const { item, daysLeft, daysSincePurchase } = p;
  const level = urgencyOf(daysLeft);
  return (
    <li>
      <button className="item-row" onClick={onClick} aria-label={`${item.name}の操作を開く`}>
        <span className="item-main">
          <span className="item-name">{item.name}</span>
          <span className="item-sub">
            {item.amount}
            {item.unit}
            {item.count !== null && `・${item.count}パック`}
            {item.memo ? `・📝${item.memo}` : ""}
            <span className="muted">・買って{daysSincePurchase}日</span>
          </span>
        </span>
        <span className={`days ${level}`}>{daysText(daysLeft)}</span>
        <span className="chev" aria-hidden>
          ›
        </span>
      </button>
    </li>
  );
}

/** 食材をタップしたときの小窓：使った分を減らす・期限の理由・編集 */
function ItemSheet({
  p,
  today,
  onClose,
  onSave,
  onDelete,
  onUse,
}: {
  p: PrioritizedItem;
  today: string;
  onClose: () => void;
  onSave: (item: Ingredient, v: Partial<Ingredient>) => void;
  onDelete: (item: Ingredient) => void;
  onUse: (item: Ingredient, used: number) => void;
}) {
  const { item, expiry, daysLeft } = p;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const level = urgencyOf(daysLeft);

  if (editing) {
    return (
      <Sheet title={`${item.name}を編集`} onClose={onClose}>
        <ItemForm
          initial={item}
          today={today}
          submitLabel="保存する"
          onSubmit={(v) => onSave(item, v)}
          onDelete={() => {
            if (window.confirm(`「${item.name}」を在庫から削除しますか？（数秒間は取り消せます）`)) onDelete(item);
          }}
        />
      </Sheet>
    );
  }

  // よく使う量はボタンで選べるようにします（g や ml のときは「1g」は出しません）
  const quick = [
    { label: `1${item.unit}`, v: 1, show: item.amount > 1 && !["g", "ml"].includes(item.unit) },
    { label: "半分", v: roundAmount(item.amount / 2), show: true },
    { label: "全部使った", v: item.amount, show: true },
  ].filter((q) => q.show);

  function use(v: number) {
    if (!Number.isFinite(v) || v <= 0) return setError("0より大きい数を入れてください");
    onUse(item, Math.min(v, item.amount));
  }

  return (
    <Sheet title={item.name} onClose={onClose}>
      <div className="sheet-summary">
        <span className="sheet-amount">
          {item.amount}
          {item.unit}
        </span>
        <span className={`days ${level}`}>{daysText(daysLeft)}</span>
      </div>
      <p className="small">
        期限の目安：<strong>{formatShort(expiry.date)}</strong>
        <br />
        <span className="muted">{expiry.reason}</span>
      </p>
      {level === "over" && <p className="small error-text">目安を過ぎています。食べる前に、見た目・におい・表示をよく確かめてください。</p>}

      <h3>使った分を減らす</h3>
      <div className="chips">
        {quick.map((q) => (
          <button key={q.label} className="chip" onClick={() => use(q.v)}>
            {q.label}
          </button>
        ))}
      </div>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          use(value === "" ? NaN : Number(value));
        }}
      >
        <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`使った量（${item.unit}）`} aria-label={`使った量（${item.unit}）`} />
        <button type="submit">減らす</button>
      </form>
      {error && <p className="error-text">{error}</p>}
      <p className="muted small">量が0になったら在庫から外します（数秒間は取り消せます）。</p>

      <hr />
      <button className="secondary full" onClick={() => setEditing(true)}>
        ✏️ 量・日付・メモを編集
      </button>
    </Sheet>
  );
}
