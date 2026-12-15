"use client";
// ============================================================
// Claude アプリとの「コピー・貼り付け」連携の部品です。
// API（アプリから Claude を直接呼ぶ有料の窓口）は使わず、人の手で橋渡しします。
//
//   ① ボタン1つで「依頼文をコピー」と「Claudeを開く」を同時に行う
//   ② Claude アプリで貼り付けて送信 → 返答をコピー
//   ③ このアプリに戻って「貼り付けて読み取る」を押す
// nextBar を付けると、①と③を画面の下の大きなボタンにも出します（コピー前は①、コピー後は③）。
//
// コピーや貼り付けのボタンが使えない環境（古いブラウザ、鍵マークのない http のページなど）でも
// 手でコピー・貼り付けできるよう、文字の欄も用意しています。
// ============================================================

import { useState, type ReactNode } from "react";
import { NextBar, revealAlert } from "./Flow";

/** Claude の新しい会話を開くアドレス。iPhone に Claude アプリが入っていれば、アプリで開くことがあります */
export const CLAUDE_URL = "https://claude.ai/new";

export interface PasteOutcome {
  ok: boolean;
  /** 失敗したときのメッセージ */
  error?: string;
  /** 直し方 */
  hint?: string;
}

interface Props {
  /** 依頼文を作る関数（押した瞬間の最新の在庫で作るため、関数で受け取ります） */
  getPrompt: () => string;
  /** 貼り付けられた返答を読み取る関数 */
  onPaste: (text: string) => PasteOutcome;
  /** ②の説明（レシートの写真を添付する、など） */
  sendStep?: ReactNode;
  /** 画面の下の大きなボタンにも、今やること（コピー／貼り付け）を出すか */
  nextBar?: boolean;
}

/** クリップボード（コピーした物の一時置き場）に書き込みます。成功したら true */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 下の古い方法を試します */
  }
  // 古い方法：見えない文字欄に入れて選択し、コピーの命令を出します
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ClaudeBridge({ getPrompt, onPaste, sendStep, nextBar }: Props) {
  const [copied, setCopied] = useState(false);
  const [manualPrompt, setManualPrompt] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [outcome, setOutcome] = useState<PasteOutcome | null>(null);
  const [pasteBtnFailed, setPasteBtnFailed] = useState(false);

  async function copy(): Promise<boolean> {
    const prompt = getPrompt();
    const ok = await copyText(prompt);
    setCopied(ok);
    // コピーに失敗したら、手でコピーできるように依頼文を表示します
    setManualPrompt(ok ? null : prompt);
    return ok;
  }

  function read(text: string) {
    setPasteText(text);
    const r = onPaste(text);
    setOutcome(r);
    // 読み取れなかったときは、理由と直し方の所まで画面を動かします
    if (!r.ok) revealAlert();
  }

  async function pasteFromClipboard() {
    try {
      if (!navigator.clipboard?.readText) throw new Error("no clipboard");
      const text = await navigator.clipboard.readText();
      read(text);
    } catch {
      setPasteBtnFailed(true);
      revealAlert();
    }
  }

  return (
    <div>
      {nextBar && (
        <NextBar
          note={copied ? "Claudeの返答をコピーしたら、ここを押します" : undefined}
          actions={
            copied
              ? [{ label: "📥 Claudeの返答を貼り付ける", onClick: () => void pasteFromClipboard() }]
              : [{ label: "📋 コピーしてClaudeを開く", href: CLAUDE_URL, external: true, onClick: () => void copy() }]
          }
        />
      )}
      <ol className="steps-guide">
        <li>
          <strong>依頼文をコピーして、Claudeを開きます</strong>
          {nextBar ? (
            <p className="small" style={{ margin: "4px 0" }}>
              画面の下の大きな「📋 コピーしてClaudeを開く」を押します。
            </p>
          ) : null}
          <div className="btn-row">
            {/* リンクを押すと Claude が開きます。同時に onClick で依頼文をコピーします（下の大きなボタンと同じ物は出しません） */}
            {!nextBar && (
              <a className="btn" href={CLAUDE_URL} target="_blank" rel="noopener noreferrer" onClick={() => void copy()}>
                📋 コピーしてClaudeを開く
              </a>
            )}
            <button className="secondary" onClick={() => void copy()}>
              コピーだけ
            </button>
          </div>
          {copied && <p className="small done-mark">依頼文をコピーしました。</p>}
          {manualPrompt && (
            <div className="notice error">
              自動でコピーできませんでした。下の欄を長押しして「すべてを選択」→「コピー」してください。
              <textarea readOnly value={manualPrompt} onFocus={(e) => e.currentTarget.select()} style={{ marginTop: 6 }} />
            </div>
          )}
          <details>
            <summary>依頼文の中身を見る</summary>
            <pre className="small" style={{ whiteSpace: "pre-wrap", background: "var(--card)", padding: 8, borderRadius: 8 }}>
              {getPrompt()}
            </pre>
          </details>
        </li>
        <li>
          {sendStep ?? (
            <>
              <strong>Claudeの入力欄に貼り付けて送信します</strong>
              <p className="small muted">入力欄を長押し →「ペースト」→ 送信。</p>
            </>
          )}
        </li>
        <li>
          <strong>返答をコピーして、このアプリに戻ります</strong>
          <p className="small muted">返答の下にある「コピー」ボタンを押すと、返答全体をコピーできます。</p>
        </li>
        <li>
          <strong>貼り付けて読み取ります</strong>
          {nextBar ? (
            <p className="small" style={{ margin: "4px 0" }}>
              画面の下の大きな「📥 Claudeの返答を貼り付ける」を押します。
            </p>
          ) : (
            <button className="full" style={{ marginTop: 6 }} onClick={() => void pasteFromClipboard()}>
              📥 貼り付けて読み取る
            </button>
          )}
          {pasteBtnFailed && (
            <p className="small lack" role="alert" data-alert>
              ボタンから貼り付けできませんでした（許可されなかったか、使えない環境です）。下の欄を長押しして「ペースト」してください。
            </p>
          )}
          <textarea
            aria-label="Claudeの返答"
            placeholder="ここに長押しで貼り付けても読み取れます"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            // 欄に貼り付けたら、すぐに読み取ります（ボタンを押す手間を減らすため）
            onPaste={(e) => {
              const t = e.clipboardData.getData("text");
              if (t) {
                e.preventDefault();
                read(t);
              }
            }}
            style={{ marginTop: 8, minHeight: 90 }}
          />
          {pasteText && (
            <button className="secondary full" onClick={() => read(pasteText)}>
              欄の中身を読み取る
            </button>
          )}
          {outcome && !outcome.ok && (
            <div className="notice error" role="alert" data-alert>
              <strong>{outcome.error}</strong>
              {outcome.hint && <p className="small">{outcome.hint}</p>}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
