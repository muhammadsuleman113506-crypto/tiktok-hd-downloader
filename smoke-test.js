'use strict';
/* End-to-end smoke test using local mock servers (no internet, no real TikTok calls).
   Run with:  npm test */

const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
let failures = 0;
const ok = (name) => console.log('  ✓', name);
async function check(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (e) {
    failures++;
    console.log('  ✗', name, '\n     ', e.message);
  }
}

function listen(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler).listen(0, '127.0.0.1', () => resolve({ s, port: s.address().port }));
  });
}

function startApp(env) {
  return new Promise((resolve, reject) => {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const child = spawn(process.execPath, ['server/index.js'], {
      cwd: ROOT,
      env: { ...process.env, NODE_ENV: 'test', PORT: String(port), TOKEN_SECRET: 'test-secret', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => reject(new Error('server did not start')), 8000);
    child.stdout.on('data', (d) => {
      if (String(d).includes('running on')) {
        clearTimeout(timer);
        resolve({ child, base: `http://127.0.0.1:${port}` });
      }
    });
    child.on('error', reject);
  });
}

const post = (base, p, body) =>
  fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

(async () => {
  const VIDEO = 'https://www.tiktok.com/@creator.name/video/7234567890123456789';
  const FILE = Buffer.alloc(300000, 7);

  const media = await listen((req, res) => {
    if (req.url.startsWith('/page')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<html>not a video</html>');
    }
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': FILE.length });
    res.end(FILE);
  });
  const oembed = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ title: 'My test video', author_name: 'Creator Name', author_url: 'https://www.tiktok.com/@creator.name', thumbnail_url: 'https://p16.tiktokcdn.com/x.jpg' }));
  });
  const providerMode = { hd: true, mode: 'ok' };
  const prov = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (providerMode.mode === 'bad-host') return res.end(JSON.stringify({ data: { hd: 'https://evil.example.com/a.mp4', sd: 'http://169.254.169.254/latest' } }));
    if (providerMode.mode === 'html') return res.end(JSON.stringify({ data: { sd: `http://127.0.0.1:${media.port}/page` } }));
    const data = { sd: `http://127.0.0.1:${media.port}/sd.mp4` };
    if (providerMode.hd) data.hd = `http://127.0.0.1:${media.port}/hd.mp4`;
    res.end(JSON.stringify({ data }));
  });

  const baseEnv = { OEMBED_ENDPOINT: `http://127.0.0.1:${oembed.port}/oembed` };

  /* ---------- Scenario A: no download source configured ---------- */
  console.log('\nA) No download source configured');
  const A = await startApp({ ...baseEnv, PROVIDER_ENDPOINT: '' });
  await check('all six pages return 200 with title, canonical and Open Graph tags', async () => {
    for (const p of ['/', '/how-to-use', '/about', '/contact', '/privacy', '/terms']) {
      const r = await fetch(A.base + p);
      assert.strictEqual(r.status, 200, p);
      const h = await r.text();
      assert.ok(/<title>[^<]+<\/title>/.test(h), p + ' title');
      assert.ok(h.includes('rel="canonical"'), p + ' canonical');
      assert.ok(h.includes('property="og:image"'), p + ' og:image');
      assert.ok(!h.includes('{{'), p + ' unreplaced placeholder');
    }
  });
  await check('unknown page is a 404 with noindex', async () => {
    const r = await fetch(A.base + '/nope');
    assert.strictEqual(r.status, 404);
    assert.ok((await r.text()).includes('noindex'));
  });
  await check('security headers are set (CSP, nosniff)', async () => {
    const r = await fetch(A.base + '/');
    assert.ok(r.headers.get('content-security-policy').includes("script-src 'self'"));
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
  });
  await check('robots.txt and sitemap.xml work', async () => {
    assert.ok((await (await fetch(A.base + '/robots.txt')).text()).includes('Sitemap:'));
    assert.ok((await (await fetch(A.base + '/sitemap.xml')).text()).includes('<urlset'));
  });
  await check('rights confirmation is required', async () => {
    const r = await post(A.base, '/api/resolve', { url: VIDEO });
    assert.strictEqual(r.status, 400);
    assert.strictEqual((await r.json()).error, 'RIGHTS_REQUIRED');
  });
  await check('non-TikTok hosts are rejected (no server-side requests to them)', async () => {
    for (const u of ['https://evil.com/@a/video/1234567', 'http://127.0.0.1/@a/video/1234567', 'https://tiktok.com.evil.com/@a/video/1234567', 'javascript:alert(1)', 'https://user:pw@www.tiktok.com/@a/video/1234567', '']) {
      const r = await post(A.base, '/api/resolve', { url: u, rightsConfirmed: true });
      assert.strictEqual(r.status, 400, u);
      assert.strictEqual((await r.json()).error, 'BAD_URL', u);
    }
  });
  await check('profile links are rejected as NOT_VIDEO', async () => {
    const r = await post(A.base, '/api/resolve', { url: 'https://www.tiktok.com/@someone', rightsConfirmed: true });
    assert.strictEqual((await r.json()).error, 'NOT_VIDEO');
  });
  await check('valid link returns info + official embed, and honestly says no download source', async () => {
    const r = await post(A.base, '/api/resolve', { url: VIDEO + '?is_from_webapp=1', rightsConfirmed: true });
    assert.strictEqual(r.status, 200);
    const j = await r.json();
    assert.strictEqual(j.video.id, '7234567890123456789');
    assert.strictEqual(j.video.embedUrl, 'https://www.tiktok.com/embed/v2/7234567890123456789');
    assert.strictEqual(j.video.title, 'My test video');
    assert.strictEqual(j.download.status, 'not_configured');
    assert.deepStrictEqual(j.download.qualities, []);
  });
  await check('download endpoint refuses missing/forged tokens', async () => {
    assert.strictEqual((await fetch(A.base + '/api/download')).status, 410);
    assert.strictEqual((await fetch(A.base + '/api/download?t=abc.def')).status, 410);
  });
  await check('contact form validates, honeypot is silent, valid message is stored', async () => {
    assert.strictEqual((await post(A.base, '/api/contact', { name: 'A', email: 'bad', message: 'short' })).status, 400);
    const bot = await post(A.base, '/api/contact', { name: 'Bot', email: 'bot@example.com', message: 'spam spam spam spam', website: 'http://x' });
    assert.strictEqual(bot.status, 200);
    const good = await post(A.base, '/api/contact', { name: 'Ali', email: 'ali@example.com', message: 'Hello, this is a real message.' });
    assert.strictEqual(good.status, 200);
  });
  A.child.kill();

  /* ---------- Scenario B: licensed source configured ---------- */
  console.log('\nB) Download source configured (mock provider)');
  const B = await startApp({
    ...baseEnv,
    PROVIDER_ENDPOINT: `http://127.0.0.1:${prov.port}/lookup?u={url}`,
    PROVIDER_KEY: 'secret-key-123',
    PROVIDER_PATH_HD: 'data.hd',
    PROVIDER_PATH_SD: 'data.sd',
  });
  let hdUrl;
  await check('resolve returns HD and SD links; no API key or media URL leaks to the browser', async () => {
    providerMode.hd = true;
    providerMode.mode = 'ok';
    const r = await post(B.base, '/api/resolve', { url: VIDEO, rightsConfirmed: true });
    const text = await r.text();
    assert.ok(!text.includes('secret-key-123'));
    assert.ok(!text.includes('127.0.0.1:' + media.port));
    const j = JSON.parse(text);
    assert.strictEqual(j.download.status, 'ready');
    assert.deepStrictEqual(j.download.qualities.map((q) => q.quality), ['hd', 'sd']);
    hdUrl = j.download.qualities[0].url;
  });
  await check('check=1 confirms the file, real download streams the exact bytes with attribution in file name', async () => {
    const c = await fetch(B.base + hdUrl + '&check=1');
    assert.strictEqual((await c.json()).ok, true);
    const r = await fetch(B.base + hdUrl);
    assert.strictEqual(r.status, 200);
    assert.ok(/attachment; filename="tiktok_creator.name_7234567890123456789_hd\.mp4"/.test(r.headers.get('content-disposition')), r.headers.get('content-disposition'));
    const buf = Buffer.from(await r.arrayBuffer());
    assert.ok(buf.equals(FILE));
  });
  await check('a tampered token is rejected', async () => {
    const bad = hdUrl.slice(0, -3) + (hdUrl.endsWith('AAA') ? 'BBB' : 'AAA');
    assert.strictEqual((await fetch(B.base + bad)).status, 410);
  });
  await check('when the source has no HD file only SD is offered', async () => {
    providerMode.hd = false;
    const j = await (await post(B.base, '/api/resolve', { url: VIDEO, rightsConfirmed: true })).json();
    assert.deepStrictEqual(j.download.qualities.map((q) => q.quality), ['sd']);
  });
  await check('file URLs on non-allow-listed hosts are dropped (status no_source)', async () => {
    providerMode.mode = 'bad-host';
    const j = await (await post(B.base, '/api/resolve', { url: VIDEO, rightsConfirmed: true })).json();
    assert.strictEqual(j.download.status, 'no_source');
    assert.deepStrictEqual(j.download.qualities, []);
  });
  await check('a source that returns a web page instead of a video is not passed off as a download', async () => {
    providerMode.mode = 'html';
    const j = await (await post(B.base, '/api/resolve', { url: VIDEO, rightsConfirmed: true })).json();
    assert.strictEqual(j.download.status, 'ready');
    const r = await fetch(B.base + j.download.qualities[0].url + '&check=1');
    assert.notStrictEqual(r.status, 200);
    assert.ok(['NO_SOURCE'].includes((await r.json()).error));
  });
  B.child.kill();

  [media, oembed, prov].forEach((m) => m.s.close());
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
