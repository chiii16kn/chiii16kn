"use client";
// 画面の下からせり上がる小窓（ダイアログ）です。編集や確認に使います。
// 背景の暗い部分を押すと閉じます。

import { useEffect, useRef, type ReactNode } from "react";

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
  const box = useRef<HTMLDivElement>(null);
  // Esc で閉じるときに、いつも最新の onClose を呼ぶための入れ物
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  // 小窓を開いている間は、後ろの画面がスクロールしないようにします
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  // 開いたら小窓に注目を移し（読み上げがここから始まる）、Esc キーで閉じられるようにします
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div className="overlay" onClick={onClose}>
      {/* 小窓の中を押したときは閉じないように、クリックの伝わりを止めます */}
      <div ref={box} tabIndex={-1} className="sheet" role="dialog" aria-modal="true" aria-label={title || label || "詳しく"} onClick={(e) => e.stopPropagation()}>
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
