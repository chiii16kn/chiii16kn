"use client";
// ============================================================
// データを守るための声かけです（どちらも閉じられます）。
//   ・InstallTip：iPhone の Safari で開いているときに「ホーム画面に追加」をすすめる
//       （Safari は、しばらく開かないサイトのデータを消すことがあるため。
//         ホーム画面のアプリにすると消えにくくなり、全画面で使えます）
//       Android の Chrome では「追加する」ボタンから、その場で追加できます
//   ・BackupTip：前回のバックアップから30日以上たったら、設定へ案内する
// ============================================================
import { useEffect, useState } from "react";
import Link from "next/link";
import { useStore } from "./StoreProvider";
import { backupDue } from "@/lib/servings";
import { hasDemoItems } from "@/lib/demo";

const TIP_KEY = "meguru:install-tip-hidden";

/** Android の Chrome が出す「ホーム画面に追加できます」の合図 */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export function InstallTip() {
  const [mode, setMode] = useState<"ios" | "android" | null>(null);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (localStorage.getItem(TIP_KEY)) return;
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (ios) {
      setMode("ios");
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
      setMode("android");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!mode) return null;
  const hide = () => {
    localStorage.setItem(TIP_KEY, "1");
    setMode(null);
  };

  return (
    <div className="notice info keep-tip" role="note">
      <div style={{ flex: 1 }}>
        <strong>📲 ホーム画面に追加すると、データが消えにくくなります</strong>
        {mode === "ios" ? (
          <p className="small" style={{ margin: "4px 0 0" }}>
            画面下の <b>共有ボタン（□に↑）</b> →「<b>ホーム画面に追加</b>」。アプリのように全画面で開けます。
          </p>
        ) : (
          <div className="btn-row" style={{ marginTop: 6 }}>
            <button
              className="small-btn"
              onClick={async () => {
                await promptEvent?.prompt();
                hide();
              }}
            >
              追加する
            </button>
          </div>
        )}
      </div>
      <button className="tip-close" onClick={hide} aria-label="この案内を閉じる">
        ✕
      </button>
    </div>
  );
}

export function BackupTip() {
  const { data, today } = useStore();
  const { due, days } = backupDue(data.settings, data.items.length, today);
  // 見本の冷蔵庫を表示中は、バックアップをすすめません（見本のデータなので）
  if (!due || hasDemoItems(data)) return null;
  return (
    <div className="notice warn" role="note">
      <span>
        💾 {days === null ? "まだバックアップがありません。" : `前回のバックアップから${days}日たちました。`}
        機種変更やデータの消去に備えて、書き出しておくと安心です。
        <Link href="/settings" style={{ marginLeft: 6 }}>
          設定へ
        </Link>
      </span>
    </div>
  );
}
