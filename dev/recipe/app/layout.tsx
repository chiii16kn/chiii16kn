// ============================================================
// すべての画面に共通する「枠」です。
// どの画面でも、データの共有（StoreProvider）と下のメニューが入ります。
// ============================================================

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreProvider } from "@/components/StoreProvider";
import { BottomNav } from "@/components/BottomNav";
import { OfflineReady } from "@/components/OfflineReady";
import { SyncManager } from "@/components/SyncManager";
import { DemoBanner } from "@/components/DemoMode";

export const metadata: Metadata = {
  title: "めぐるごはん",
  description: "冷蔵庫の食材を期限の近い順に使い切るための、レシピ提案アプリ",
  // iPhoneの「ホーム画面に追加」で、アプリのように全画面で開くための設定です
  appleWebApp: { capable: true, title: "めぐるごはん", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 画面の端（ノッチやホームバーの部分）まで使い、余白は CSS で調整します
  viewportFit: "cover",
  // 画面の上の帯の色（ダークモードは隠しているので、いつもクリーム色）
  themeColor: "#fff8f0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <StoreProvider>
          <SyncManager>
            <main>
              <DemoBanner />
              {children}
            </main>
            <BottomNav />
            <OfflineReady />
          </SyncManager>
        </StoreProvider>
      </body>
    </html>
  );
}
