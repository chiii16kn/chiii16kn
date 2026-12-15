// ============================================================
// オフラインでも開けるようにする「サービスワーカー」です。
// サービスワーカー＝ブラウザの裏で動き、通信を中継してくれる小さなプログラム。
//   ・画面（HTML）：まずネットから最新を取りに行き、つながらない時だけ保存しておいた物を出す
//   ・部品（/_next/static/ の JS・CSS）：名前に版番号が入っているので、保存した物をそのまま使う
// データ（冷蔵庫の中身）はもともと端末の中（localStorage）にあるので、通信は要りません。
// ============================================================
const CACHE = "meguru-v2";
// 保存しておく部品の数の上限（アプリを更新するたびに古い部品が増え続けないように）
const MAX_ENTRIES = 120;

/** 保存が多くなりすぎたら、古い物から消します（画面のページは残します） */
async function trim() {
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  const assets = keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/static/"));
  const extra = keys.length - MAX_ENTRIES;
  for (const k of assets.slice(0, Math.max(0, extra))) await cache.delete(k);
}
const PAGES = ["/", "/suggest", "/recipes", "/shopping", "/records", "/add", "/settings", "/memo", "/receipt"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 1ページ取れなくても、ほかは保存できるように1つずつ入れます
      .then((cache) => Promise.all(PAGES.map((p) => cache.add(p).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外のサイト（クックパッド等）には手を出さない
  if (url.pathname.startsWith("/api/")) return; // 同期の通信は保存せず、いつも最新を取りに行く

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy)).then(trim);
            }
            return res;
          }),
      ),
    );
    return;
  }

  // 画面や画像：ネット優先、だめなら保存した物
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === "navigate" || url.pathname.match(/\.(png|ico|svg|webmanifest)$|icon|manifest/))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req, { ignoreSearch: true })
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("/") : undefined))
          .then((hit) => hit || new Response("オフラインです", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } })),
      ),
  );
});
