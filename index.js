'use strict';

const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');

const config = require('./config');
const api = require('./routes/api');
const pages = require('./lib/pages');
const provider = require('./lib/provider');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'https:'],
        'media-src': ["'self'"],
        'frame-src': ['https://www.tiktok.com'],
        'connect-src': ["'self'"],
        'form-action': ["'self'"],
        'base-uri': ["'self'"],
        'object-src': ["'none'"],
        'frame-ancestors': ["'self'"],
        // Over plain http (local testing) upgrading sub-resources would break the page.
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression());

// ---- API -------------------------------------------------------------
app.use('/api', express.json({ limit: '8kb' }), api);

// ---- Static assets ---------------------------------------------------
app.use(
  express.static(path.join(__dirname, '..', 'public'), {
    maxAge: '1h',
    setHeaders(res, file) {
      if (/\/img\//.test(file) || /\.(woff2?|ico|png|svg)$/.test(file)) res.setHeader('Cache-Control', 'public, max-age=604800');
    },
  })
);

// ---- SEO files -------------------------------------------------------
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${pages.baseUrl(req)}/sitemap.xml\n`);
});
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(pages.sitemap(req)));

// ---- Pages -----------------------------------------------------------
app.get(Object.keys(pages.PAGES), (req, res) => {
  const route = req.path.length > 1 ? req.path.replace(/\/+$/, '') : '/';
  const { html } = pages.render(req, route);
  res.type('html').send(html);
});
// "/page/" -> "/page"
app.get(/^\/(.+)\/$/, (req, res, next) => (pages.PAGES['/' + req.params[0]] ? res.redirect(301, '/' + req.params[0]) : next()));

app.use((req, res) => {
  const { html } = pages.render(req, 404);
  res.status(404).type('html').send(html);
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[server]', err && err.message);
  res.status(500).type('text').send('Something went wrong.');
});

if (require.main === module) {
  const server = app.listen(config.port, () => {
    console.log(`TikTok HD Downloader running on http://localhost:${config.port}`);
    if (config.tokenSecretIsRandom) {
      console.warn('[warn] TOKEN_SECRET is not set. A random one is used, so download links stop working after a restart.');
    }
    if (!provider.enabled()) {
      console.warn('[info] No download source configured (PROVIDER_ENDPOINT). The site shows video info and the official TikTok player and says clearly that no file is available.');
    } else if (!config.provider.pathHd && !config.provider.pathSd) {
      console.warn('[warn] PROVIDER_ENDPOINT is set but PROVIDER_PATH_HD / PROVIDER_PATH_SD are empty, so no file can be found.');
    }
  });
  server.requestTimeout = 0; // let large downloads finish
}

module.exports = app;
