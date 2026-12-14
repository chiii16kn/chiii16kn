"use client";
// ============================================================
// サービスワーカー（public/sw.js）を登録するだけの、目に見えない部品です。
// これで、ホーム画面から開いたときに電波がなくても画面が出ます。
// 開発中（npm run dev）は古い画面が残ると混乱するので、本番だけで動かします。
// ============================================================
import { useEffect } from "react";

export function OfflineReady() {
  useEffect(() => {
    // 「このサイトのデータは消さないで」とブラウザにお願いします（認められるかはブラウザ次第・無料）
    void navigator.storage?.persist?.().catch(() => false);
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // 登録できなくても、アプリはふつうに使えます
    });
  }, []);
  return null;
}
