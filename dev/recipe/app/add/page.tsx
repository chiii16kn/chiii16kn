"use client";
// ============================================================
// 「追加」画面です（冷蔵庫の右下の「＋」から開きます）。
//   ・よく買う食材：絵文字のタイルをタップするだけで追加（量は前回と同じ・買った日は今日）
//   ・レシートから：Claudeアプリでレシートを読み取って、まとめて追加
//   ・自分で入力：名前・量・メモなどを細かく入れる（小窓で開きます）
// ============================================================

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/components/StoreProvider";
import { ItemForm } from "@/components/ItemForm";
import { Sheet } from "@/components/Sheet";
import { createItem } from "@/lib/inventory";
import { quickCandidates } from "@/lib/quickAdd";
import { addToStore } from "@/lib/actions";
import { foodEmoji } from "@/lib/foodEmoji";
import type { AppData, Ingredient } from "@/lib/types";

export default function AddPage() {
  const { data, update, ready, today, notify } = useStore();
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  // 今回この画面で追加した数（タイルの右上に「+2」のように出します）
  const [added, setAdded] = useState<Record<string, number>>({});

  if (!ready) return <p className="muted">読み込み中…</p>;

  const candidates = quickCandidates(data.buyStats, 15);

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
      <header className="page-header">
        <div>
          <h1>食材を入れる</h1>
          <p className="page-sub">タップするだけで冷蔵庫に入ります</p>
        </div>
        <button className="secondary small-btn" onClick={() => router.push("/")}>
          完了
        </button>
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
      <button className="choice sky" onClick={() => setFormOpen(true)}>
        <span className="choice-emoji" aria-hidden>
          ✏️
        </span>
        <span>
          <strong>自分で入力する</strong>
          <span className="sub">名前・量・メモ（冷凍した等）を入れます</span>
        </span>
      </button>

      {formOpen && (
        <Sheet title="自分で入力" onClose={() => setFormOpen(false)}>
          <ItemForm
            today={today}
            submitLabel="冷蔵庫に入れる"
            onSubmit={(v) => {
              add({
                ...createItem({ name: v.name, amount: v.amount, unit: v.unit, count: v.count, purchasedOn: v.purchasedOn, memo: v.memo }),
                baseDays: v.baseDays,
                baseDaysSource: v.baseDaysSource,
                expiryManual: v.expiryManual,
              });
              setFormOpen(false);
            }}
          />
        </Sheet>
      )}
    </>
  );
}
