"use client";
// 画面の下からせり上がる小窓（ダイアログ）です。編集や確認に使います。
// 背景の暗い部分を押すと閉じます。

import { useEffect, type ReactNode } from "react";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // 小窓を開いている間は、後ろの画面がスクロールしないようにします
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="overlay" onClick={onClose}>
      {/* 小窓の中を押したときは閉じないように、クリックの伝わりを止めます */}
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="ghost" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
