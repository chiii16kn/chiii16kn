"use client";
// ============================================================
// 使う流れの案内に使う部品です。
//   ・FlowSteps：画面の上の「段階の帯」。今どこにいるかを色で示します
//   ・NextBar：画面の下に出す、大きな「次へ」ボタン（1つ、または2つ）
// メニューを探さなくても、NextBar を押していけば最後まで進めるようにしています。
// ============================================================

import Link from "next/link";
import type { ReactNode } from "react";
import { STEPS } from "@/lib/flow";
import type { FlowStep } from "@/lib/types";

export function FlowSteps({ current }: { current: FlowStep }) {
  const at = STEPS.findIndex((s) => s.step === current);
  return (
    <ol className="flow-steps" aria-label={`今の段階：${STEPS[at].label}（${at + 1}/${STEPS.length}）`}>
      {STEPS.map((s, i) => (
        <li key={s.step} className={i === at ? "now" : i < at ? "past" : ""} aria-current={i === at ? "step" : undefined}>
          <span className="flow-num" aria-hidden>
            {i < at ? "✓" : i + 1}
          </span>
          <span className="flow-label">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** NextBar に並べるボタン1つ分。href ならリンク、onClick ならボタンになります */
export interface NextAction {
  label: ReactNode;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** 2つ並べるときの、控えめなほう */
  secondary?: boolean;
  /** アプリの外（Claude など）を新しいタブで開くリンク */
  external?: boolean;
}

/**
 * 画面の下に固定する「次へ」ボタン。
 * 下のメニューのすぐ上に出します。この部品がある画面は、CSS（main:has(.next-bar)）で
 * 画面の下に余白を広げるので、中身がボタンに隠れません。
 */
export function NextBar({ actions, note }: { actions: NextAction[]; note?: ReactNode }) {
  return (
    <>
      <div className="next-bar">
        {note && <p className="next-note">{note}</p>}
        <div className="next-row">
          {actions.map((a, i) =>
            a.href && a.external ? (
              <a key={i} className={`btn ${a.secondary ? "secondary" : ""}`} href={a.href} target="_blank" rel="noopener noreferrer" onClick={a.onClick}>
                {a.label}
              </a>
            ) : a.href && !a.disabled ? (
              <Link key={i} className={`btn ${a.secondary ? "secondary" : ""}`} href={a.href} onClick={a.onClick}>
                {a.label}
              </Link>
            ) : (
              <button key={i} className={a.secondary ? "secondary" : ""} onClick={a.onClick} disabled={a.disabled}>
                {a.label}
              </button>
            ),
          )}
        </div>
      </div>
    </>
  );
}
