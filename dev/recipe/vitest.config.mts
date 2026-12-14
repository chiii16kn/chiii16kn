import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// テスト（自動の動作確認）の設定です。
// "@/lib/..." という書き方をテストでも使えるようにしています。
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
