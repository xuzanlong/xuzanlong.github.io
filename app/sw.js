/* 离线缓存：iPhone 加到主屏幕后断网也能打开
 * 注意：线上版没有 vendor/xlsx 文件，缓存清单不能包含它，否则 install 整体失败。
 */
const CACHE = 'yh-device-registry-v5';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './js/core.js',
  './js/app.js',
  './js/autosync.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const CDN = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all(
        ASSETS.map(u => c.add(u).catch(() => {})).concat(
          CDN.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {}))
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isCdn = CDN.indexOf(url.href) >= 0;
  if (url.origin !== location.origin && !isCdn) return;
  // 站内文件（html/js/css）走「先联网取最新、取不到再用缓存」，
  // 否则手机/iPad 会一直跑旧版本，改了代码也看不到更新。
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(e.request).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      }).catch(() =>
        caches.match(e.request).then(hit => hit || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
      )
    );
    return;
  }
  // CDN 资源（xlsx / html2canvas / jspdf）保持缓存优先，省流量也稳
  e.respondWith(
    caches.match(e.request).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      }).catch(() => (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
