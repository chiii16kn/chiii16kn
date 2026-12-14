"use client";
// 画面下のメニューです（5つ）。今いる画面を、やさしい色の背景で示します。
// 「追加」「レシート」「メモの相談」は冷蔵庫から開く画面なので、そのときは「冷蔵庫」を光らせます。
// 「設定」は「記録」から開くので、そのときは「記録」を光らせます。

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "./StoreProvider";

const TABS = [
  { href: "/", icon: "🧊", label: "冷蔵庫", also: ["/add", "/receipt", "/memo"] },
  { href: "/suggest", icon: "🍳", label: "献立", also: [] },
  { href: "/recipes", icon: "📖", label: "レシピ", also: [] },
  { href: "/shopping", icon: "🛒", label: "買い物", also: [] },
  { href: "/records", icon: "🏅", label: "記録", also: ["/settings"] },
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
