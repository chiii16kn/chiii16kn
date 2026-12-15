"use client";
// 画面下のメニューです（3つ）。今いる画面を、やさしい色の背景で示します。
// 使う流れ（食材を入れる → 決める → 作る → 整理）は、各画面の下の「次へ」ボタンで進むので、
// メニューは「ホーム」「買い物リスト」「設定」だけにしています（迷わないように）。
// 流れの途中の画面（追加・決める・作るなど）にいるときは「ホーム」を光らせます。

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "./StoreProvider";

const TABS = [
  { href: "/", icon: "🧊", label: "ホーム", also: ["/add", "/receipt", "/memo", "/suggest", "/cook"] },
  { href: "/shopping", icon: "🛒", label: "買い物リスト", also: [] },
  { href: "/settings", icon: "⚙️", label: "設定", also: [] },
];

export function BottomNav() {
  const pathname = usePathname();
  const { data } = useStore();
  // 買い物リストの残り件数を、メニューに小さく表示します
  const shoppingLeft = data.shopping.filter((s) => !s.checked).length;

  return (
    <nav className="bottom-nav" aria-label="メニュー">
      {TABS.map((t) => {
        const active = pathname === t.href || t.also.some((p) => pathname.startsWith(p));
        return (
          <Link key={t.href} href={t.href} className={active ? "active" : ""}>
            <span className="icon" aria-hidden>
              {t.icon}
            </span>
            {t.label}
            {t.href === "/shopping" && shoppingLeft > 0 && <span className="nav-count">{shoppingLeft}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
