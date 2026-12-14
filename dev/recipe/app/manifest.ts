// ホーム画面に追加したときの、アプリとしての情報です（名前・色・アイコンなど）。
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "めぐるごはん",
    short_name: "めぐるごはん",
    description: "冷蔵庫の食材を期限の近い順に使い切るための、レシピ提案アプリ",
    start_url: "/",
    display: "standalone", // ブラウザのアドレス欄を出さず、アプリのように表示します
    background_color: "#fff8f0",
    theme_color: "#fff8f0",
    lang: "ja",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
