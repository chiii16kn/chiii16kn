"use client";
// ============================================================
// 「食材を入れる」画面です（ホームの「買い物してきた」から開きます）。流れの ① です。
//   ・よく買う食材：絵文字のタイルをタップするだけで追加（量は前回と同じ・買った日は今日）
//   ・レシートから：Claudeアプリでレシートを読み取って、まとめて追加
//   ・食材の一覧：分類のタブと検索で、約70種類の食材からタップで追加
//   ・自分で入力：名前・量・メモなどを細かく入れる（小窓で開きます）
// 入れ終わったら、画面の下の「次へ：ごはんを決める」で、献立を決める画面へ進みます。
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/StoreProvider";
import { FlowSteps, NextBar } from "@/components/Flow";
import { ItemForm } from "@/components/ItemForm";
import { Sheet } from "@/components/Sheet";
import { createItem } from "@/lib/inventory";
import { quickCandidates, searchCatalog } from "@/lib/quickAdd";
import type { FoodCategory } from "@/lib/foodData";

const CATS: ("すべて" | FoodCategory)[] = ["すべて", "野菜", "きのこ", "肉", "魚", "卵・乳", "大豆・加工品", "主食", "果物"];
import { addToStore } from "@/lib/actions";
import { foodEmoji } from "@/lib/foodEmoji";
import type { AppData, Ingredient } from "@/lib/types";

export default function AddPage() {
  const { data, update, ready, today, notify } = useStore();
  // 自分で入力の小窓：null＝閉じている／文字＝その名前を入れた状態で開く
  const [formName, setFormName] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("すべて");
  // 今回この画面で追加した数（タイルの右上に「+2」のように出します）
  const [added, setAdded] = useState<Record<string, number>>({});

  if (!ready) return <p className="muted">読み込み中…</p>;

  const candidates = quickCandidates(data.buyStats, 15);
  const addedCount = Object.values(added).reduce((a, b) => a + b, 0);
  const catalog = searchCatalog(query, cat);

  /** 追加して、「取り消す」で追加前の状態に戻せるようにします */
  function add(item: Ingredient) {
    let before: AppData | null = null;
    update((d) => {
      before = d;
      return addToStore(d, item);
    });
    setAdded((a) => ({ ...a, [item.name]: (a[item.name] ?? 0) + 1 }));
    notify(`${foodEmoji(item.name)} ${item.name} ${item.amount}${item.unit} を入れました`, () => {
      if (before) {
        const snapshot = before;
        update(() => snapshot);
        setAdded((a) => ({ ...a, [item.name]: Math.max(0, (a[item.name] ?? 1) - 1) }));
      }
    });
  }

  return (
    <>
      <FlowSteps current="add" />
      <header className="page-header">
        <div>
          <h1>食材を入れる</h1>
          <p className="page-sub">買ってきた物をタップするだけで冷蔵庫に入ります</p>
        </div>
      </header>

      <div className="tiles" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        {candidates.map((c) => (
          <button
            key={c.name}
            className="tile ok"
            style={{ minHeight: 118, padding: "12px 4px 10px", position: "relative" }}
            onClick={() => add(createItem({ name: c.name, amount: c.amount, unit: c.unit, purchasedOn: today }))}
          >
            {added[c.name] ? (
              <span className="nav-count" style={{ top: 6, right: 8, fontSize: "0.8rem" }}>
                +{added[c.name]}
              </span>
            ) : null}
            <span className="tile-emoji" aria-hidden style={{ fontSize: "2.2rem" }}>
              {foodEmoji(c.name)}
            </span>
            <span className="tile-name" style={{ fontSize: "0.95rem" }}>
              {c.name}
            </span>
            <span className="tile-amount">
              {c.amount}
              {c.unit}
            </span>
          </button>
        ))}
      </div>
      <p className="muted small" style={{ textAlign: "center" }}>
        量は前回と同じ・買った日は今日で入ります（あとで直せます）
      </p>

      <h2>🔍 ほかの食材</h2>
      <input
        className="search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="食材の名前で探す（例：さば）"
        aria-label="食材を探す"
      />
      <div className="scroll-chips" role="group" aria-label="分類">
        {CATS.map((c) => (
          <button key={c} className={`chip small-btn ${cat === c ? "on" : ""}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="catalog">
        {catalog.map((f) => (
          <button
            key={f.name}
            className="catalog-item"
            onClick={() => add(createItem({ name: f.name, amount: f.amount, unit: f.unit, purchasedOn: today }))}
          >
            {added[f.name] ? <span className="nav-count catalog-count">+{added[f.name]}</span> : null}
            <span aria-hidden>{foodEmoji(f.name)}</span>
            <span className="catalog-name">{f.name}</span>
          </button>
        ))}
      </div>
      {query.trim() && (
        <button className="secondary full" style={{ marginTop: 10 }} onClick={() => setFormName(query.trim())}>
          ✏️「{query.trim()}」を自分で入れる
        </button>
      )}

      <h2>ほかの入れ方</h2>
      <Link className="choice peach" href="/receipt">
        <span className="choice-emoji" aria-hidden>
          🧾
        </span>
        <span>
          <strong>レシートから入れる</strong>
          <span className="sub">写真をClaudeに読み取ってもらいます</span>
        </span>
      </Link>
      <button className="choice sky" onClick={() => setFormName("")}>
        <span className="choice-emoji" aria-hidden>
          ✏️
        </span>
        <span>
          <strong>自分で入力する</strong>
          <span className="sub">名前・量・メモ（冷凍した等）を入れます</span>
        </span>
      </button>

      <NextBar
        note={addedCount > 0 ? `この画面で ${addedCount} 品入れました` : undefined}
        actions={[{ label: "次へ：ごはんを決める 🍳", href: "/suggest" }]}
      />

      {formName !== null && (
        <Sheet title="自分で入力" onClose={() => setFormName(null)}>
          <ItemForm
            initialName={formName || undefined}
            today={today}
            submitLabel="冷蔵庫に入れる"
            onSubmit={(v) => {
              add({
                ...createItem({ name: v.name, amount: v.amount, unit: v.unit, count: v.count, purchasedOn: v.purchasedOn, memo: v.memo }),
                baseDays: v.baseDays,
                baseDaysSource: v.baseDaysSource,
                expiryManual: v.expiryManual,
              });
              setFormName(null);
            }}
          />
        </Sheet>
      )}
    </>
  );
}
