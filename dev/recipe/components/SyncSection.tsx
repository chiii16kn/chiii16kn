"use client";
// 設定画面の「他の端末と同期」の表示部分です。しくみは SyncManager.tsx と lib/sync.ts にあります。

import { useState } from "react";
import { useSync } from "@/components/SyncManager";
import { useStore } from "@/components/StoreProvider";

export function SyncSection() {
  const sync = useSync();
  const { notify } = useStore();
  const [input, setInput] = useState("");
  const [working, setWorking] = useState(false);
  const [show, setShow] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setWorking(true);
    try {
      await fn();
    } finally {
      setWorking(false);
    }
  }

  async function copyCode() {
    if (!sync.code) return;
    try {
      await navigator.clipboard.writeText(sync.code);
      notify("同期コードをコピーしました。もう一方の端末に貼り付けてください");
    } catch {
      notify("コピーできませんでした。表示して、書き写してください");
    }
  }

  if (sync.state === "unavailable" && !sync.code) {
    return (
      <div className="card small">
        <p>同期の保存先がまだ準備されていません。準備ができるまでは、この端末だけで使えます（データは今まで通り安全です）。</p>
      </div>
    );
  }

  if (!sync.code) {
    return (
      <div className="card">
        <p className="small">
          ログインなしで、スマホとパソコンなどのデータをそろえます。データは<strong>端末の中で暗号化</strong>してから預けるので、保存先にも中身は読めません。
        </p>
        <button className="full" disabled={working} onClick={() => void run(sync.start)}>
          この端末から同期を始める
        </button>
        <hr />
        <p className="small">
          <strong>すでに別の端末で始めている場合</strong>（この端末のデータは、そちらの内容に置き換わります）
        </p>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="同期コードを貼り付け" aria-label="同期コード" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        <button className="secondary full" style={{ marginTop: 8 }} disabled={working || !input.trim()} onClick={() => void run(() => sync.join(input))}>
          この同期コードで参加する
        </button>
        {sync.message && (
          <p className="error-text" role="alert">
            {sync.message}
          </p>
        )}
      </div>
    );
  }

  const when = sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "まだ";
  return (
    <div className="card">
      <p className="small">
        {sync.state === "syncing" ? "同期しています…" : sync.state === "error" || sync.state === "unavailable" ? "⚠️ 同期できていません" : "✅ 同期しています"}
        <span className="muted">（最後：{when}）</span>
      </p>
      {sync.message && (
        <p className="error-text" role="alert">
          {sync.message}
        </p>
      )}
      <p className="small">もう一台の端末の「他の端末と同期」に、この同期コードを入れてください。</p>
      <p className="small">
        <code style={{ wordBreak: "break-all", userSelect: "all" }}>{show ? sync.code : "••••-••••-••••-••••-••••-••••-••••-••••"}</code>
      </p>
      <p className="small muted">⚠️ この同期コードを知っている人は、データを読み書きできます。人に見せたり、SNSに載せたりしないでください。</p>
      <div className="btn-row">
        <button className="secondary" onClick={() => setShow((v) => !v)}>
          {show ? "隠す" : "表示する"}
        </button>
        <button className="secondary" onClick={() => void copyCode()}>
          コピー
        </button>
        <button disabled={working || sync.state === "syncing"} onClick={() => void run(sync.syncNow)}>
          今すぐ同期
        </button>
      </div>
      <hr />
      <button
        className="danger"
        disabled={working}
        onClick={() => {
          if (!window.confirm("この端末の同期をやめて、預けていたデータも消します。他の端末の同期もできなくなります（各端末のデータは残ります）。よろしいですか？")) return;
          void run(() => sync.stop(true)).then(() => notify("同期をやめて、預けていたデータを消しました"));
        }}
      >
        同期をやめる（預けたデータも消す）
      </button>
    </div>
  );
}
