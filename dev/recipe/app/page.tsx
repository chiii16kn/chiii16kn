"use client";
// ============================================================
// ホーム（冷蔵庫）画面です。
//   1. 続きから：流れの途中で閉じたとき、続きの画面へ1回で戻れます
//   2. 次に作るごはん：献立があるとき
//   3. 食材のタイル：期限の近い順。絵文字＋名前＋残り日数。タイルの色が急ぎ具合
//        ピンク＝目安を過ぎた／ピーチ＝今日まで／レモン＝2日以内／白＝まだ大丈夫
//   4. 画面の下の大きなボタン2つ：「買い物してきた」「ごはんを決める」
// タイルをタップすると、「使った」「編集」ができる小窓が開きます。
// ============================================================

import { NextBar } from "@/components/Flow";
import { cookHref, resumeOf } from "@/lib/flow";
import { estimateValue } from "@/lib/money";
import { InstallTip } from "@/components/KeepSafe";
import { fmtAmount } from "@/lib/amount";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { Disclaimer } from "@/components/Disclaimer";
import { Sheet } from "@/components/Sheet";
import { ItemForm } from "@/components/ItemForm";
import { prioritize, urgencyOf, type PrioritizedItem } from "@/lib/priority";
import { removeItem, roundAmount, subtract, updateItem } from "@/lib/inventory";
import { formatShort } from "@/lib/dates";
import { nextRecipe } from "@/lib/planUtils";
import { foodEmoji } from "@/lib/foodEmoji";
import { findFood } from "@/lib/foodData";
import { logFood } from "@/lib/foodLog";
import type { AppData, Ingredient } from "@/lib/types";

/** 冷蔵庫の絞り込み（食材表の分類をまとめた物） */
const GROUPS = [
  { label: "すべて", cats: [] as string[] },
  { label: "🥬 野菜", cats: ["野菜", "きのこ", "果物"] },
  { label: "🍖 肉・魚", cats: ["肉", "魚"] },
  { label: "🥚 卵・乳・豆", cats: ["卵・乳", "大豆・加工品"] },
  { label: "🍚 その他", cats: ["主食", "その他"] },
];
const groupOf = (name: string) => {
  const cat = findFood(name)?.category ?? "その他";
  return GROUPS.findIndex((g, i) => i > 0 && g.cats.includes(cat));
};

export default function FridgePage() {
  const { data, update, ready, today, notify } = useStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [group, setGroup] = useState(0);

  if (!ready) return <p className="muted">読み込み中…</p>;

  // 量が0の物（使い切った物）は出しません
  const all = prioritize(data.items.filter((x) => x.amount > 0), today);
  const list = group === 0 ? all : all.filter((p) => groupOf(p.item.name) === group);
  const selected = all.find((p) => p.item.id === selectedId) ?? null;
  const needAdvice = all.filter((p) => p.expiry.needsAdvice).length;
  // 2つのグループに分けます：早めに使う（2日以内・過ぎた物）／まだ大丈夫
  const early = list.filter((p) => urgencyOf(p.daysLeft) !== "ok");
  const later = list.filter((p) => urgencyOf(p.daysLeft) === "ok");

  /**
   * 冷蔵庫から外して、数秒間は「取り消す」で元に戻せるようにします。
   * kind を渡すと「使い切った／捨てた」の記録（使い切り率）にも残します。
   */
  function remove(item: Ingredient, message: string, kind?: "used" | "wasted") {
    let before: AppData | null = null;
    update((d) => {
      before = d;
      return { ...d, items: removeItem(d.items, item.id), foodLog: kind
          ? logFood(d.foodLog, item.name, kind, today, kind === "wasted" ? estimateValue(item.name, item.amount, item.unit) : estimateValue(item.name))
          : d.foodLog };
    });
    notify(message, () => {
      if (before) {
        const snap = before;
        update(() => snap);
      }
    });
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>冷蔵庫</h1>
          <p className="page-sub">
            {formatShort(today)}・{all.length}品
          </p>
        </div>
      </header>

      <Resume />
      {all.length === 0 ? (
        <div className="welcome">
          <div className="big-emoji">🧊🍳♻️</div>
          <h2 style={{ marginTop: 4 }}>めぐるごはんへようこそ</h2>
          <p className="small">冷蔵庫の食材を、期限が近い物から、数日かけて使い切るためのアプリです。</p>
          <ol className="welcome-steps">
            <li>
              <strong>食材を入れる</strong>
              <span>下の「買い物してきた」から。よく買う食材はタップだけ、レシートからもまとめて入れられます</span>
            </li>
            <li>
              <strong>ごはんを決める</strong>
              <span>Claudeに相談して、期限が近い食材から使い切る数日分の献立を決めます</span>
            </li>
            <li>
              <strong>作って、余りを整理する</strong>
              <span>使った分を冷蔵庫から引き、残りを次のごはんにつなげます</span>
            </li>
          </ol>
          <p className="muted small" style={{ marginTop: 10 }}>
            登録・ログインは不要。データはこの端末の中だけに保存されます。
          </p>
        </div>
      ) : (
        <>
          <NextMeal />
          <InstallTip />
          <Disclaimer />

          {needAdvice > 0 && (
            <Link className="btn secondary full small-btn" href="/memo" style={{ marginBottom: 8 }}>
              📝 メモの反映をClaudeに相談（{needAdvice}件）
            </Link>
          )}

          {all.length >= 6 && (
            <div className="scroll-chips" role="group" aria-label="種類で絞り込み">
              {GROUPS.map((g, i) => (
                <button key={g.label} className={`chip small-btn ${group === i ? "on" : ""}`} aria-pressed={group === i} onClick={() => setGroup(i)}>
                  {g.label}
                </button>
              ))}
            </div>
          )}
          {list.length === 0 && <p className="muted small">この種類の食材はありません。</p>}
          {early.length > 0 && (
            <>
              <h2 className="section-title">
                早めに使う<span className="count">{early.length}品</span>
              </h2>
              <div className="tiles">
                {early.map((p) => (
                  <Tile key={p.item.id} p={p} onClick={() => setSelectedId(p.item.id)} />
                ))}
              </div>
            </>
          )}
          {later.length > 0 && (
            <>
              <h2 className="section-title">
                まだ大丈夫<span className="count">{later.length}品</span>
              </h2>
              <div className="tiles">
                {later.map((p) => (
                  <Tile key={p.item.id} p={p} onClick={() => setSelectedId(p.item.id)} />
                ))}
              </div>
            </>
          )}
          <p className="legend" style={{ marginTop: 14 }}>
            <span>
              <i style={{ background: "var(--pink)" }} />
              過ぎた
            </span>
            <span>
              <i style={{ background: "var(--peach)" }} />
              今日まで
            </span>
            <span>
              <i style={{ background: "var(--lemon)" }} />
              2日以内
            </span>
            <span>
              <i style={{ background: "var(--card)", boxShadow: "inset 0 0 0 1px var(--line)" }} />
              まだ大丈夫
            </span>
          </p>
        </>
      )}

      {/* 画面の下の大きなボタン2つ（指示書：ホームは冷蔵庫の中身と、大きなボタン2つ） */}
      <NextBar
        actions={[
          { label: <span className="stack">🛒<span>買い物してきた</span></span>, href: "/add", secondary: true },
          { label: <span className="stack">🍳<span>ごはんを決める</span></span>, href: "/suggest" },
        ]}
      />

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
          onWaste={(item) => {
            setSelectedId(null);
            remove(item, `🗑「${item.name}」を捨てた記録にしました`, "wasted");
          }}
          onFreeze={(item) => {
            update((d) => ({ ...d, items: updateItem(d.items, item.id, { memo: "冷凍した" }, today) }));
            setSelectedId(null);
            notify(`🧊「${item.name}」を冷凍にしました。期限の目安が延びます`, () =>
              update((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? item : x)) })),
            );
          }}
          onUse={(item, used) => {
            const after = subtract(item, used);
            setSelectedId(null);
            if (after.amount <= 0) {
              remove(item, `♻️「${item.name}」を使い切りました！`, "used");
            } else {
              update((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? after : x)) }));
              notify(`「${item.name}」を ${fmtAmount(used, item.unit)} 減らしました（残り ${fmtAmount(after.amount, after.unit)}）`, () =>
                update((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? item : x)) })),
              );
            }
          }}
        />
      )}
    </>
  );
}

/** 続きから：流れの途中（買い物・作る・整理）で閉じたとき、続きの画面へ戻るカード */
function Resume() {
  const { data, today } = useStore();
  const r = resumeOf(data, today);
  if (!r) return null;
  return (
    <Link className="resume" href={r.href}>
      <span aria-hidden>🔖</span>
      <span>
        <span className="resume-sub">続きから</span>
        {r.label}
      </span>
      <span className="resume-go" aria-hidden>
        ›
      </span>
    </Link>
  );
}

/** 献立があるときの「次に作るごはん」。押すと、そのレシピの「作る」画面へ */
function NextMeal() {
  const { data, today } = useStore();
  const next = data.plan ? nextRecipe(data.plan, data.items, today) : null;
  // 「続きから」で同じレシピを出しているときは、二重に出しません
  if (!next || resumeOf(data, today)?.href.includes(encodeURIComponent(next.id))) return null;
  return (
    <div className="hero mint">
      <p className="hero-label">次に作るごはん（献立から）</p>
      <p className="hero-title">🍳 {next.name}</p>
      <Link className="btn" href={cookHref(next.id)}>
        レシピを見て作る
      </Link>
    </div>
  );
}

/** 残り日数の短い表示 */
function daysText(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft}日過ぎ`;
  if (daysLeft === 0) return "今日まで";
  return `あと${daysLeft}日`;
}

/** 食材のタイル1枚 */
function Tile({ p, onClick }: { p: PrioritizedItem; onClick: () => void }) {
  const { item, daysLeft } = p;
  return (
    <button className={`tile ${urgencyOf(daysLeft)}`} onClick={onClick} aria-label={`${item.name}、${daysText(daysLeft)}。タップで使った・編集`}>
      <span className="tile-emoji" aria-hidden>
        {foodEmoji(item.name)}
      </span>
      <span className="tile-name">{item.name}</span>
      <span className="tile-amount">{fmtAmount(item.amount, item.unit)}</span>
      <span className="tile-days">{daysText(daysLeft)}</span>
      {item.memo && <span className="tile-memo">📝{item.memo}</span>}
    </button>
  );
}

/** タイルをタップしたときの小窓：大きなボタンで「使った」、編集、期限の理由 */
function ItemSheet({
  p,
  today,
  onClose,
  onSave,
  onDelete,
  onUse,
  onWaste,
  onFreeze,
}: {
  p: PrioritizedItem;
  today: string;
  onClose: () => void;
  onSave: (item: Ingredient, v: Partial<Ingredient>) => void;
  onDelete: (item: Ingredient) => void;
  onUse: (item: Ingredient, used: number) => void;
  onWaste: (item: Ingredient) => void;
  onFreeze: (item: Ingredient) => void;
}) {
  const { item, expiry, daysLeft, daysSincePurchase } = p;
  const [editing, setEditing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    return (
      <Sheet title={`${item.name}を編集`} onClose={onClose}>
        <ItemForm
          initial={item}
          today={today}
          submitLabel="保存する"
          onSubmit={(v) => onSave(item, v)}
          onDelete={() => {
            if (window.confirm(`「${item.name}」を冷蔵庫から削除しますか？（数秒間は取り消せます）`)) onDelete(item);
          }}
        />
      </Sheet>
    );
  }

  function use(v: number) {
    if (!Number.isFinite(v) || v <= 0) return setError("0より大きい数を入れてください");
    onUse(item, Math.min(v, item.amount));
  }

  // g や ml のときは「1g使った」は出しません
  const canOne = item.amount > 1 && !["g", "ml"].includes(item.unit);

  return (
    <Sheet title="" label={item.name} onClose={onClose}>
      <div className="sheet-hero">
        <div className="tile-emoji" aria-hidden>
          {foodEmoji(item.name)}
        </div>
        <h2 style={{ margin: "2px 0" }}>{item.name}</h2>
        <div className="sheet-amount">{fmtAmount(item.amount, item.unit)}</div>
        <p className="muted small">
          目安 {formatShort(expiry.date)}（{daysText(daysLeft)}）・買って{daysSincePurchase}日
        </p>
      </div>
      {urgencyOf(daysLeft) === "over" && <p className="notice error small">目安を過ぎています。食べる前に、見た目・におい・表示をよく確かめてください。</p>}

      <h3>どれくらい使った？</h3>
      <div className="big-grid">
        {canOne && <button onClick={() => use(1)}>1{item.unit}</button>}
        <button onClick={() => use(roundAmount(item.amount / 2))}>半分</button>
        <button onClick={() => use(item.amount)}>ぜんぶ</button>
        <button className="secondary" onClick={() => setTyping(true)}>
          量を入れる
        </button>
      </div>
      {typing && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            use(value === "" ? NaN : Number(value));
          }}
        >
          <input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`使った量（${item.unit}）`} aria-label={`使った量（${item.unit}）`} />
          <button type="submit">減らす</button>
        </form>
      )}
      {error && <p className="error-text">{error}</p>}

      <div className="btn-row" style={{ marginTop: 14 }}>
        {!/冷凍/.test(item.memo) && daysLeft >= 0 && (
          <button className="secondary small-btn" onClick={() => onFreeze(item)}>
            🧊 冷凍した
          </button>
        )}
        <button
          className="secondary small-btn"
          onClick={() => {
            if (window.confirm(`「${item.name}」を捨てた記録にして、冷蔵庫から外しますか？`)) onWaste(item);
          }}
        >
          🗑 捨てた
        </button>
        <button className="secondary small-btn" onClick={() => setEditing(true)}>
          ✏️ 直す
        </button>
      </div>
      <details style={{ marginTop: 8 }}>
        <summary>期限の目安の理由</summary>
        <p className="small muted">{expiry.reason}</p>
      </details>
    </Sheet>
  );
}
