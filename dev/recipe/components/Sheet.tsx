"use client";
// 画面の下からせり上がる小窓（ダイアログ）です。編集や確認に使います。
// 背景の暗い部分を押すと閉じます。

import { useEffect, type ReactNode } from "react";

export function Sheet({
  title,
  label,
  onClose,
  children,
}: {
  title: string;
  /** 読み上げ用の名前。題名を出さない小窓で使います */
  label?: string;
  onClose: () => void;
  children: ReactNode;
}) {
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
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title || label || "詳しく"} onClick={(e) => e.stopPropagation()}>
        {/* 題名が空のとき（食材の詳しい画面など）は、✕だけを右上に浮かせて、余白の1行を作らないようにします */}
        <div className={title ? "sheet-head" : "sheet-head no-title"}>
          {title && <h2>{title}</h2>}
          <button className="ghost" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
