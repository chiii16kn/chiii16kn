"use client";
// ============================================================
// 「作り方モード」：料理中に見る、全画面の手順表示です。
//   ・1手順ずつ大きな文字で表示し、大きな「次へ」「戻る」で進めます（濡れた手でも押しやすく）
//   ・手順に「10分」などがあれば、その時間のタイマーを出します
//   ・料理中に画面が暗くならないようにします（対応している端末だけ）
//   ・最後の手順で「できた！」を押すと、「作った」（在庫から引く）に進みます
// ============================================================

import { useEffect, useRef, useState } from "react";
import { fmtAmount } from "./PlanView";
import type { Recipe } from "@/lib/types";

/** 手順の文から、タイマーにする分数を探します（「10〜15分」なら少ないほうの10分） */
export function minutesIn(step: string): number | null {
  const m = step.normalize("NFKC").match(/(\d+(?:\.\d+)?)\s*(?:[〜~-]\s*\d+\s*)?分/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 && n <= 120 ? n : null;
}

export function CookMode({ recipe, onClose, onDone }: { recipe: Recipe; onClose: () => void; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [showIng, setShowIng] = useState(false);
  const steps = recipe.steps.length ? recipe.steps : ["（手順がありません）"];
  const step = steps[i];
  const last = i === steps.length - 1;

  // 画面が暗くならないようにします（Wake Lock という仕組み。未対応の端末では何もしません）
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      void lock?.release().catch(() => {});
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="cookmode" role="dialog" aria-modal="true" aria-label={`${recipe.name}の作り方`}>
      <div className="cookmode-head">
        <button className="ghost" onClick={onClose} aria-label="作り方モードを閉じる">
          ✕ 閉じる
        </button>
        <strong className="cookmode-title">{recipe.name}</strong>
        <button className="ghost" onClick={() => setShowIng((v) => !v)} aria-expanded={showIng}>
          🧺 材料
        </button>
      </div>
      {showIng && (
        <div className="cookmode-ing">
          {recipe.ingredients.map((g, k) => (
            <span key={k} className="ing seasoning">
              {g.name} {fmtAmount(g.amount, g.unit)}
            </span>
          ))}
        </div>
      )}
      <div className="cookmode-progress" aria-hidden>
        {steps.map((_, k) => (
          <span key={k} className={k <= i ? "on" : ""} />
        ))}
      </div>
      <p className="cookmode-count">
        手順 {i + 1} / {steps.length}
      </p>
      <p className="cookmode-step" aria-live="polite">
        {step}
      </p>
      {minutesIn(step) !== null && <Timer key={i} minutes={minutesIn(step)!} />}
      <div className="cookmode-nav">
        <button className="secondary" disabled={i === 0} onClick={() => setI(i - 1)}>
          ← 戻る
        </button>
        {last ? (
          <button className="peach-btn" onClick={onDone}>
            🎉 できた！
          </button>
        ) : (
          <button onClick={() => setI(i + 1)}>次へ →</button>
        )}
      </div>
    </div>
  );
}

/** 手順のタイマー。終わったら音とバイブで知らせます（音は端末の設定によって鳴らないことがあります） */
function Timer({ minutes }: { minutes: number }) {
  const total = Math.round(minutes * 60);
  const [left, setLeft] = useState(total);
  const [running, setRunning] = useState(false);
  const endAt = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const rest = Math.max(0, Math.round(((endAt.current ?? 0) - Date.now()) / 1000));
      setLeft(rest);
      if (rest === 0) {
        setRunning(false);
        alarm();
      }
    }, 250);
    return () => clearInterval(id);
  }, [running]);

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className={`timer ${left === 0 ? "done" : ""}`}>
      <span className="timer-time" aria-live="polite">
        ⏱ {mm}:{ss}
      </span>
      {left === 0 ? (
        <button className="small-btn" onClick={() => setLeft(total)}>
          ⏰ 時間です！（もう一度）
        </button>
      ) : running ? (
        <button
          className="secondary small-btn"
          onClick={() => {
            setRunning(false);
            endAt.current = null;
          }}
        >
          一時停止
        </button>
      ) : (
        <button
          className="small-btn"
          onClick={() => {
            endAt.current = Date.now() + left * 1000;
            setRunning(true);
          }}
        >
          {left === total ? `${minutes}分タイマー` : "再開"}
        </button>
      )}
    </div>
  );
}

/** 短い音とバイブ。Web Audio（ブラウザの音の機能）で「ピピピ」を鳴らします */
function alarm() {
  try {
    navigator.vibrate?.([300, 150, 300]);
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.3, 0.6].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.18);
    });
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    /* 音が出せない端末では何もしません */
  }
}
