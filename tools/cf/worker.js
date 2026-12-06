const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', mp3: 'audio/mpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' };
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    let key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    if (!key || key.endsWith('/')) key += 'index.html';
    const body = await env.FILES.get(key, 'arrayBuffer');
    if (!body) return new Response('Not found', { status: 404 });
    const ext = key.split('.').pop().toLowerCase();
    const longCache = /^assets\//.test(key);
    return new Response(body, { headers: { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': longCache ? 'public, max-age=86400' : 'public, max-age=60' } });
  },
};
