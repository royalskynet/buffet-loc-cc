const BUILD = 'e354341359d902d2';
const CACHE = `coastline-${BUILD}`;
const CACHE_PREFIX = 'coastline-';
const SHELL = ["./","index.html","style.css","theme.css","menu.css","app.js","view.js","water.js","art-map.js","story-pack.js","talk-ui.js","audio.js","ambience.js","save.js","settings.js","casebook.js","menu.js","ink.js","story.json","casebook.json","meta.json","about.json","art-manifest.json","stories.json","talk-fallback.json","manifest.webmanifest","fonts/fonts.css","fonts/title-600.woff2","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png"];
const shellUrls = SHELL.map((file) => new URL(file, self.registration.scope).toString());
const appShell = new URL('./', self.registration.scope).toString();
const scopePath = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(shellUrls);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map((key) => caches.delete(key)));
  })());
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200) {
    try {
      await cache.put(request, response.clone());
    } catch {}
  }
  return response;
}

async function navigationResponse(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(appShell);
  if (hit) return hit;
  return fetch(request);
}

function rangeParts(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start = 0;
  let end = size - 1;
  if (match[1] === '') {
    const length = Number(match[2]);
    if (!Number.isSafeInteger(length) || length <= 0) return null;
    start = Math.max(0, size - length);
  } else {
    start = Number(match[1]);
    if (match[2] !== '') end = Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return null;
  return { start, end };
}

async function fullMedia(request, cache) {
  const hit = await cache.match(request.url);
  if (hit) return hit;
  const response = await fetch(request.url);
  if (response.status === 200) {
    try {
      await cache.put(request.url, response.clone());
    } catch {}
  }
  return response;
}

async function mediaResponse(request) {
  const cache = await caches.open(CACHE);
  const full = await fullMedia(request, cache);
  const header = request.headers.get('range');
  if (!header || full.status !== 200) return full;
  const blob = await full.blob();
  const parts = rangeParts(header, blob.size);
  if (!parts) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'content-range': `bytes */${blob.size}` },
    });
  }
  const body = blob.slice(parts.start, parts.end + 1, blob.type || 'audio/mpeg');
  return new Response(body, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'content-type': full.headers.get('content-type') || 'audio/mpeg',
      'content-length': String(body.size),
      'content-range': `bytes ${parts.start}-${parts.end}/${blob.size}`,
      'accept-ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(scopePath)) return;
  if (url.pathname.includes('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
    return;
  }
  if (url.pathname.includes('/audio/')) {
    event.respondWith(mediaResponse(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});
