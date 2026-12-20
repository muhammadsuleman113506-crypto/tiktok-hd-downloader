'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { Readable, Transform, pipeline } = require('stream');
const rateLimit = require('express-rate-limit');

const config = require('../config');
const { AppError, USER_AGENT, fetchT } = require('../lib/http');
const { parseInputUrl, resolveCanonical, fetchOembed } = require('../lib/tiktok');
const provider = require('../lib/provider');
const token = require('../lib/token');

const router = express.Router();

const limiter = (limit, windowMs) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'RATE_LIMIT' }),
  });

const safeName = (s, max = 40) =>
  String(s || 'video')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, max) || 'video';

/* ------------------------------------------------------------------ */
/* POST /api/resolve : validate link, read public info, look up files  */
/* ------------------------------------------------------------------ */
router.post('/resolve', limiter(20, 60 * 1000), async (req, res, next) => {
  try {
    const { url, rightsConfirmed } = req.body || {};
    if (rightsConfirmed !== true) throw new AppError('RIGHTS_REQUIRED', 400);

    const parsed = parseInputUrl(url);
    if (!parsed) throw new AppError('BAD_URL', 400);

    const { canonical, videoId, username } = await resolveCanonical(parsed);
    const info = await fetchOembed(canonical);

    const author = info.authorName || username;
    const video = {
      id: videoId,
      title: info.title,
      author,
      username,
      authorUrl: info.authorUrl || `https://www.tiktok.com/@${username}`,
      thumbnail: info.thumbnail,
      pageUrl: canonical,
      embedUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
    };

    let download = { status: 'not_configured', qualities: [] };
    if (provider.enabled()) {
      try {
        const files = await provider.lookup(canonical);
        const qualities = [];
        for (const q of ['hd', 'sd']) {
          if (!files[q]) continue;
          qualities.push({
            quality: q,
            url:
              '/api/download?t=' +
              token.sign({ u: files[q], n: `tiktok_${safeName(username)}_${videoId}_${q}.mp4` }),
          });
        }
        download = { status: 'ready', qualities };
      } catch (e) {
        download = {
          status: e instanceof AppError && e.code === 'NO_SOURCE' ? 'no_source' : 'error',
          qualities: [],
        };
      }
    }

    res.set('Cache-Control', 'no-store');
    res.json({ video, download });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ */
/* GET /api/download : stream a file through the server                */
/* The real file URL and any API key never reach the browser.          */
/* ------------------------------------------------------------------ */
async function openMedia(startUrl, signal) {
  let current = startUrl;
  for (let hop = 0; hop < 4; hop++) {
    if (!provider.isAllowedMediaUrl(current)) throw new AppError('NO_SOURCE', 502);
    let res;
    try {
      res = await fetchT(
        current,
        { redirect: 'manual', signal, headers: { 'user-agent': USER_AGENT, accept: 'video/*,*/*;q=0.5' } },
        15000,
        true
      );
    } catch {
      throw new AppError('SOURCE_ERROR', 502);
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      await res.body?.cancel().catch(() => {});
      if (!loc) throw new AppError('SOURCE_ERROR', 502);
      try {
        current = new URL(loc, current).href;
      } catch {
        throw new AppError('SOURCE_ERROR', 502);
      }
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new AppError('SOURCE_ERROR', 502);
    }
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (!(type.startsWith('video/') || type.includes('octet-stream'))) {
      await res.body?.cancel().catch(() => {});
      throw new AppError('NO_SOURCE', 502);
    }
    const length = Number(res.headers.get('content-length') || 0);
    if (length > config.maxDownloadBytes) {
      await res.body?.cancel().catch(() => {});
      throw new AppError('TOO_LARGE', 413);
    }
    return { res, type: type.startsWith('video/') ? type.split(';')[0] : 'video/mp4', length };
  }
  throw new AppError('SOURCE_ERROR', 502);
}

router.get('/download', limiter(30, 60 * 1000), async (req, res, next) => {
  const ac = new AbortController();
  res.on('close', () => ac.abort());
  try {
    const payload = token.verify(String(req.query.t || ''));
    if (!payload) throw new AppError('LINK_EXPIRED', 410);

    const media = await openMedia(payload.u, ac.signal);

    // check=1 lets the page confirm the file is really available before it starts the download.
    if (req.query.check === '1') {
      await media.res.body?.cancel().catch(() => {});
      res.set('Cache-Control', 'no-store');
      return res.json({ ok: true, size: media.length || null });
    }

    const name = safeName(String(payload.n || '').replace(/\.mp4$/, ''), 100) + '.mp4';
    res.set({
      'Content-Type': media.type,
      'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (media.length) res.set('Content-Length', String(media.length));

    let total = 0;
    const limit = new Transform({
      transform(chunk, _enc, cb) {
        total += chunk.length;
        if (total > config.maxDownloadBytes) return cb(new AppError('TOO_LARGE', 413));
        cb(null, chunk);
      },
    });
    pipeline(Readable.fromWeb(media.res.body), limit, res, () => res.destroy());
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ */
/* POST /api/contact                                                   */
/* ------------------------------------------------------------------ */
const DATA_DIR = path.join(__dirname, '..', '..', 'data');

router.post('/contact', limiter(5, 60 * 60 * 1000), async (req, res, next) => {
  try {
    const b = req.body || {};
    // Honest visitors never fill the hidden "website" field; bots usually do.
    if (b.website) return res.json({ ok: true });

    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim();
    const message = String(b.message || '').trim();
    if (name.length < 1 || name.length > 100) throw new AppError('INVALID_FORM', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) throw new AppError('INVALID_FORM', 400);
    if (message.length < 10 || message.length > 2000) throw new AppError('INVALID_FORM', 400);

    const record = { at: new Date().toISOString(), name, email, message };
    let saved = false;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.appendFileSync(path.join(DATA_DIR, 'messages.jsonl'), JSON.stringify(record) + '\n');
      saved = true;
    } catch (e) {
      console.error('[contact] could not write to disk:', e.message);
    }

    if (config.contactWebhookUrl) {
      const text = `New message from ${name} <${email}>:\n${message}`.replace(/@/g, '@\u200b').slice(0, 1900);
      try {
        const r = await fetchT(
          config.contactWebhookUrl,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text, text }) },
          8000
        );
        if (r.ok) saved = true;
        else console.error('[contact] webhook returned HTTP', r.status);
      } catch (e) {
        console.error('[contact] webhook failed:', e.message);
      }
    }
    if (!saved) throw new AppError('SERVER', 500);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.use((req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.code });
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(400).json({ error: 'BAD_URL' });
  }
  console.error('[api] unexpected error:', err && err.message);
  if (res.headersSent) return res.destroy();
  res.status(500).json({ error: 'SERVER' });
});

module.exports = router;
