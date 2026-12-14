"use client";
// 画面下のメニューです。今いる画面を色で示します。

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "./StoreProvider";

const TABS = [
  { href: "/", icon: "🧊", label: "冷蔵庫" },
  { href: "/add", icon: "➕", label: "追加" },
  { href: "/suggest", icon: "🍳", label: "提案" },
  { href: "/shopping", icon: "🛒", label: "買い物" },
  { href: "/settings", icon: "⚙️", label: "設定" },
];

export function BottomNav() {
  const pathname = usePathname();
  const { data } = useStore();
  // 買い物リストの残り件数を、メニューに小さく表示します
  const shoppingLeft = data.shopping.filter((s) => !s.checked).length;

  return (
    <nav className="bottom-nav" aria-label="メニュー">
      {TABS.map((t) => {
        const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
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
