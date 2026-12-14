/*
  オフライン時の控えを持つサービスワーカー。

  v1 は install 時に "/" の HTML をキャッシュへ焼き込み、その後
  一度も更新していなかった（キャッシュ名が固定で、このファイル自体も
  変わらなければ再インストールが起きない）。ナビゲーションの fetch が
  一瞬でも失敗すると、その何か月も前の HTML が返り、参照している
  ハッシュ付き CSS / JS はデプロイで消えているため全部 404 になって、
  素の HTML がスタイル無しで表示されていた。

  v2 の方針:
  - HTML は焼き込まない。**最後に成功した応答**を頁ごとに控え、
    fetch が失敗したときだけそれを返す
  - ハッシュ付きの静的資産（/_next/static/）は中身が変わらないので
    cache-first。控えの HTML が参照する資産も残るため、オフラインでも
    スタイル付きで表示できる

  v3 の方針（2026-12-13）:
  - 開発サーバー（next dev）の CSS は `/_next/static/chunks/...css` の
    **名前が変わらないまま中身が変わる**（応答は no-cache）。v2 はこれを
    cache-first で控えたため、手元のブラウザに古い CSS が居座り、新しく
    足したクラスが当たらず画面が崩れて見えた（ホームの 2 列が 1 列に、
    避けたい方位の枠が黒に）
  - localhost / 127.0.0.1 では何も横取りしない（素通し）。v2 の控えは
    キャッシュ名を上げたので activate で消える
  - 本番でも、応答の Cache-Control に no-cache / no-store があるもの
    （中身が変わりうる資産）は控えに入れない。ハッシュ付きの不変資産
    （immutable）だけを cache-first にする
*/
const PAGE_CACHE = "cloud-palette-pages-v3";
const ASSET_CACHE = "cloud-palette-assets-v3";

/* 開発環境（手元の next dev）。ここでは控えも横取りもしない。 */
const HOSTNAME = new URL(self.location.href || self.location.origin).hostname;
const IS_LOCAL_DEV =
  HOSTNAME === "localhost" || HOSTNAME === "127.0.0.1" || HOSTNAME === "[::1]";

/* 中身が変わりうる応答（no-cache / no-store）は控えない。 */
function isCacheableAsset(response) {
  if (!response || !response.ok) return false;
  const cc =
    (response.headers &&
      typeof response.headers.get === "function" &&
      response.headers.get("cache-control")) ||
    "";
  return !/no-cache|no-store/i.test(cc);
}

const STATIC_ASSETS = [
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];

/* 控えの上限。超えたら古い順に消す（入れた順 = keys() の順）。 */
const PAGE_LIMIT = 30;
const ASSET_LIMIT = 150;

async function putWithLimit(cacheName, request, response, limit) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const keys = await cache.keys();
  if (keys.length > limit) {
    await Promise.all(
      keys.slice(0, keys.length - limit).map((key) => cache.delete(key)),
    );
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(ASSET_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // 開発環境では控えを全部消し、自分の登録も外す（素通しで十分）
  const keep = IS_LOCAL_DEV ? [] : [PAGE_CACHE, ASSET_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => !keep.includes(name))
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim())
      .then(() => {
        if (IS_LOCAL_DEV && self.registration) {
          return self.registration.unregister();
        }
        return undefined;
      }),
  );
});

self.addEventListener("fetch", (event) => {
  // 開発環境では素通し（古い CSS / HTML を配らない）
  if (IS_LOCAL_DEV) return;
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Personal responses and consent must never enter offline storage or fallback.
  if (
    url.pathname.startsWith("/oauth/") ||
    url.pathname.startsWith("/api/mcp") ||
    url.pathname.startsWith("/.well-known/") ||
    url.pathname === "/profile/connections" ||
    url.pathname.startsWith("/profile/connections/")
  )
    return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          /* リダイレクト応答をナビゲーションに返すとブラウザが
             エラーにするため、控えには残さない。 */
          if (response.ok && !response.redirected) {
            event.waitUntil(
              putWithLimit(PAGE_CACHE, request, response.clone(), PAGE_LIMIT),
            );
          }
          return response;
        })
        .catch(async () => {
          const same = await caches.match(request, { cacheName: PAGE_CACHE });
          if (same) return same;
          return caches.match("/", { cacheName: PAGE_CACHE });
        }),
    );
    return;
  }

  if (
    url.origin === self.location.origin &&
    url.pathname.startsWith("/_next/static/")
  ) {
    event.respondWith(
      caches.match(request, { cacheName: ASSET_CACHE }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheableAsset(response)) {
            event.waitUntil(
              putWithLimit(ASSET_CACHE, request, response.clone(), ASSET_LIMIT),
            );
          }
          return response;
        });
      }),
    );
  }
});
