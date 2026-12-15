"use client";
// ============================================================
// 「冷蔵庫」画面（トップ）です。
//   1. 大きな案内カード：今いちばんやるとよいことを1つだけ
//   2. 食材のタイル：絵文字＋名前＋残り日数。タイルの色が急ぎ具合
//        ピンク＝目安を過ぎた／ピーチ＝今日まで／レモン＝2日以内／白＝まだ大丈夫
//   3. 右下の「＋」：食材を追加
// タイルをタップすると、「使った」「編集」ができる小窓が開きます。
// ============================================================

import { DemoStartButton } from "@/components/DemoMode";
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
import { isLeftoverDish, removeItem, roundAmount, subtract, updateItem } from "@/lib/inventory";
import { formatShort } from "@/lib/dates";
import { nextRecipe } from "@/lib/planUtils";
import { foodEmoji } from "@/lib/foodEmoji";
import { findFood } from "@/lib/foodData";
import { logFood } from "@/lib/foodLog";
import { buildExpiryCalendar } from "@/lib/calendar";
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

  /** 期限の目安を、カレンダーに入れるファイル（.ics）として書き出します */
  function exportCalendar() {
    const { text, count } = buildExpiryCalendar(data.items, today);
    if (count === 0) return notify("2週間以内に期限の目安が来る食材はありません");
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `meguru-kigen-${today}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify(`📅 ${count}日分の予定を書き出しました。開くとカレンダーに追加できます`);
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

      {all.length === 0 ? (
        <div className="welcome">
          <div className="big-emoji">🧊🍳♻️</div>
          <h2 style={{ marginTop: 4 }}>めぐるごはんへようこそ</h2>
          <p className="small">冷蔵庫の食材を、期限が近い物から使い切るためのアプリです。</p>
          <Link className="btn full" href="/add" style={{ marginTop: 6 }}>
            ＋ 食材を入れてはじめる
          </Link>
          <DemoStartButton />
          <ol className="welcome-steps">
            <li>
              <strong>食材を入れる</strong>
              <span>よく買う食材はタップだけ。レシートからもまとめて入れられます</span>
            </li>
            <li>
              <strong>献立を作る</strong>
              <span>期限が近い食材から使う、数日分の献立をすぐに作ります</span>
            </li>
            <li>
              <strong>「作った！」を押す</strong>
              <span>使った分が冷蔵庫から引かれ、使い切り率が記録されます</span>
            </li>
          </ol>
          <p className="muted small" style={{ marginTop: 10 }}>
            登録・ログインは不要。データはこの端末の中だけに保存されます。
          </p>
        </div>
      ) : (
        <>
          <Hero />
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
          <button className="secondary full small-btn" style={{ marginTop: 12 }} onClick={exportCalendar}>
            📅 期限の目安をカレンダーに入れる
          </button>
        </>
      )}

      {/* 右下の大きな「＋」ボタン */}
      {all.length > 0 && (
        <Link className="fab" href="/add" aria-label="食材を追加">
          ＋
        </Link>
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

/** 大きな案内カード：今いちばんやるとよいことを1つだけ出します */
function Hero() {
  const { data, today } = useStore();
  const urgent = prioritize(data.items.filter((x) => x.amount > 0), today).filter((p) => p.daysLeft >= 0 && p.daysLeft <= 2);
  // 作り置きは「🍱肉じゃが」のように短く出し、レシピ探しには材料（作り置き以外）を使います
  const names = [...new Set(urgent.map((p) => `${foodEmoji(p.item.name)}${p.item.name.replace("（作り置き）", "")}`))];
  const ingredient = urgent.find((p) => !isLeftoverDish(p.item))?.item.name;
  const next = data.plan ? nextRecipe(data.plan, data.items, today) : null;
  if (next) {
    return (
      <div className="hero mint">
        <p className="hero-label">次に作るごはん</p>
        <p className="hero-title">🍳 {next.name}</p>
        <Link className="btn" href="/suggest">
          レシピを見る
        </Link>
      </div>
    );
  }
  return (
    <div className="hero">
      <p className="hero-label">{names.length > 0 ? "🔥 早めに使いたい食材" : "今日のごはん、どうしよう？"}</p>
      {names.length > 0 ? (
        <p className="hero-title" style={{ fontSize: "1.2rem" }}>
          {names.slice(0, 4).join("　")}
          {names.length > 4 && ` ほか${names.length - 4}品`}
        </p>
      ) : (
        <p className="hero-title">使い切れる献立を考えよう</p>
      )}
      <Link className="btn" href="/suggest">
        ✨ 献立を考える
      </Link>
      {ingredient && (
        <Link className="btn secondary" href={`/recipes?ing=${encodeURIComponent(ingredient)}`} style={{ marginTop: 8 }}>
          📖 {ingredient}を使うレシピ
        </Link>
      )}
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

      <Link className="btn secondary full" style={{ marginTop: 14 }} href={`/recipes?ing=${encodeURIComponent(item.name)}`}>
        📖 {item.name}を使うレシピ
      </Link>
      <div className="btn-row">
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
