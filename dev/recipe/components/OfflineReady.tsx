"use client";
// ============================================================
// 目に見えない、データを守るための部品です。
//   ・「このサイトのデータは消さないで」とブラウザにお願いします（認められるかはブラウザ次第・無料）
//   ・オフライン対応（サービスワーカー）は、指示書にない機能のため 2026-12-15 に隠しました。
//     前の版で登録されたサービスワーカーと、その保存した画面を消して、古い画面が残らないようにします。
//     戻すときは、下の「登録をやめる」部分を navigator.serviceWorker.register("/sw.js") に戻します（public/sw.js は残してあります）。
// ============================================================
import { useEffect } from "react";

export function OfflineReady() {
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => false);
    // 前の版で登録したサービスワーカーの登録をやめ、保存した画面（meguru- で始まる物）を消します
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
    }
    if ("caches" in window) {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith("meguru")).map((k) => caches.delete(k))))
        .catch(() => undefined);
    }
  }, []);
  return null;
}
