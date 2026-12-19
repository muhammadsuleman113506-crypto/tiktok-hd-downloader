'use strict';

require('dotenv').config();
const crypto = require('crypto');

const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};
const list = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);

function jsonObject(v) {
  if (!v) return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    console.warn('[config] PROVIDER_EXTRA_HEADERS is not valid JSON and was ignored.');
    return {};
  }
}

const method = (process.env.PROVIDER_METHOD || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';

const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: int(process.env.PORT, 3000),
  siteUrl: (process.env.SITE_URL || '').trim().replace(/\/+$/, ''),
  trustProxy: int(process.env.TRUST_PROXY, 0),
  contactEmail: (process.env.CONTACT_EMAIL || '').trim(),
  tokenSecret: process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex'),
  tokenSecretIsRandom: !process.env.TOKEN_SECRET,
  tokenTtlSeconds: int(process.env.TOKEN_TTL_SECONDS, 600) || 600,
  maxDownloadBytes: (int(process.env.MAX_DOWNLOAD_MB, 200) || 200) * 1024 * 1024,
  oembedEndpoint: process.env.OEMBED_ENDPOINT || 'https://www.tiktok.com/oembed',
  contactWebhookUrl: (process.env.CONTACT_WEBHOOK_URL || '').trim(),
  provider: {
    endpoint: (process.env.PROVIDER_ENDPOINT || '').trim(),
    method,
    bodyField: process.env.PROVIDER_BODY_FIELD || 'url',
    key: process.env.PROVIDER_KEY || '',
    keyHeader: process.env.PROVIDER_KEY_HEADER || 'Authorization',
    keyPrefix: process.env.PROVIDER_KEY_PREFIX === undefined ? 'Bearer' : process.env.PROVIDER_KEY_PREFIX,
    extraHeaders: jsonObject(process.env.PROVIDER_EXTRA_HEADERS),
    pathHd: (process.env.PROVIDER_PATH_HD || '').trim(),
    pathSd: (process.env.PROVIDER_PATH_SD || '').trim(),
  },
  mediaHostSuffixes: ['tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokv.com', ...list(process.env.MEDIA_HOST_ALLOWLIST)],
};

module.exports = config;
