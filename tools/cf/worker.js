// 망자의 군주 서버. 작은 파일은 이 스크립트에 박혀 있고(build-worker.mjs가 채운다), 큰 글꼴·소리는 KV에서 꺼낸다.
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', mp3: 'audio/mpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json' };
const EMBED = {};
const bin = {}; // 디코딩한 바이트(워커 인스턴스가 살아 있는 동안 재사용)
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    let key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    if (!key || key.endsWith('/')) key += 'index.html';
    const type = TYPES[key.split('.').pop().toLowerCase()] || 'application/octet-stream';
    const e = EMBED[key];
    if (e) {
      const etag = `"${e[1]}"`;
      // 코드는 배포 직후 바로 바뀌어야 하므로 매번 확인(바뀌지 않았으면 304로 가볍게)
      const h = { 'content-type': type, etag, 'cache-control': 'public, max-age=0, must-revalidate' };
      if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h });
      const body = bin[key] || (bin[key] = Uint8Array.from(atob(e[0]), (c) => c.charCodeAt(0)));
      return new Response(body, { headers: h });
    }
    const body = await env.FILES.get(key, { type: 'arrayBuffer', cacheTtl: 86400 });
    if (!body) return new Response('Not found', { status: 404 });
    return new Response(body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=604800' } });
  },
};
