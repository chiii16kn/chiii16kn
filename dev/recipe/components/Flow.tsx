"use client";
// ============================================================
// 使う流れの案内に使う部品です。
//   ・FlowSteps：画面の上の「段階の帯」。今どこにいるかを色で示します
//   ・NextBar：画面の下に出す、大きな「次へ」ボタン（1つ、または2つ）
// メニューを探さなくても、NextBar を押していけば最後まで進めるようにしています。
// ============================================================

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useStore } from "@/components/StoreProvider";
import { STEPS, stepTarget } from "@/lib/flow";
import type { FlowStep } from "@/lib/types";

/**
 * 画面の上の「段階の帯」。丸を押すと、その段階の画面へ移れます。
 * 例：③買い物の画面で ②「決める」を押すと、献立の画面に戻れます。
 * まだ行けない段階（献立がないのに「作る」など）を押したときは、何をすればいいかをお知らせで出します。
 */
export function FlowSteps({ current }: { current: FlowStep }) {
  const { data, today, notify } = useStore();
  const pathname = usePathname();
  const at = STEPS.findIndex((s) => s.step === current);
  return (
    <ol className="flow-steps" aria-label={`今の段階：${STEPS[at].label}（${at + 1}/${STEPS.length}）。押すとその段階へ移れます`}>
      {STEPS.map((s, i) => {
        const inner = (
          <>
            <span className="flow-num" aria-hidden>
              {i < at ? "✓" : i + 1}
            </span>
            <span className="flow-label">{s.label}</span>
          </>
        );
        const target = stepTarget(s.step, data, today);
        // 今いる画面そのものの丸は、押しても何も変わらないので、ただの表示にします
        const here = i === at && target.href !== null && target.href.split("?")[0] === pathname;
        return (
          <li key={s.step} className={i === at ? "now" : i < at ? "past" : ""} aria-current={i === at ? "step" : undefined}>
            {here ? (
              <span className="flow-step-link">{inner}</span>
            ) : target.href ? (
              <Link className="flow-step-link" href={target.href} aria-label={`${i + 1} ${s.label}へ移る`}>
                {inner}
              </Link>
            ) : (
              <button type="button" className="flow-step-link" aria-label={`${i + 1} ${s.label}`} onClick={() => notify(target.why)}>
                {inner}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * エラーや注意を、画面の見える所まで動かして見せます。
 * 決定ボタンは画面の一番下に固定しているので、押したときに出るエラーの文が
 * 画面の外（下のほう）に出て、「押しても何も起きない」ように見えるのを防ぎます。
 * 見せたい文には data-alert を付けておきます。
 */
export function revealAlert() {
  // 文が画面に描かれるのを少し待ってから動かします
  window.setTimeout(() => {
    const el = document.querySelector("[data-alert]");
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, 60);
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
