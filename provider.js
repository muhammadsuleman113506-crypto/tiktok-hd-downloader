'use strict';

/**
 * Optional "download source" adapter.
 *
 * TikTok does not offer a public endpoint that returns a video file for an arbitrary link,
 * so the file URL has to come from a source you are licensed to use (for example a commercial
 * API contract, or an API that TikTok has authorised you for). This adapter talks to ONE such
 * source that you configure in .env. It never scrapes TikTok and never bypasses any protection.
 * If nothing is configured, or the source returns no file, the website says so honestly.
 */

const config = require('../config');
const { AppError, USER_AGENT, fetchT } = require('./http');

function enabled() {
  return Boolean(config.provider.endpoint);
}

function pick(obj, path) {
  if (!path) return undefined;
  return path.split('.').reduce((acc, key) => (acc === undefined || acc === null ? undefined : acc[key]), obj);
}

function hostAllowed(hostname) {
  const h = hostname.toLowerCase();
  return config.mediaHostSuffixes.some((s) => h === s || h.endsWith('.' + s));
}

/** Only https URLs on allow-listed hosts may ever be fetched by the download proxy. */
function isAllowedMediaUrl(value) {
  if (typeof value !== 'string' || value.length > 4000) return false;
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  const localTest = config.isTest && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  if (u.protocol !== 'https:' && !(localTest && u.protocol === 'http:')) return false;
  return localTest || hostAllowed(u.hostname);
}

async function lookup(videoUrl) {
  const p = config.provider;
  const url = p.endpoint.includes('{url}') ? p.endpoint.replace('{url}', encodeURIComponent(videoUrl)) : p.endpoint;
  const headers = { accept: 'application/json', 'user-agent': USER_AGENT, ...p.extraHeaders };
  if (p.key) headers[p.keyHeader] = p.keyPrefix ? `${p.keyPrefix} ${p.key}` : p.key;
  const init = { method: p.method, headers };
  if (p.method === 'POST') {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify({ [p.bodyField]: videoUrl });
  }

  let res;
  try {
    res = await fetchT(url, init, 15000);
  } catch {
    throw new AppError('SOURCE_ERROR', 502);
  }
  if (res.status === 401 || res.status === 403) {
    console.error('[provider] The download source rejected the API key (HTTP %d).', res.status);
    throw new AppError('SOURCE_ERROR', 502);
  }
  if (res.status === 404 || res.status === 422) throw new AppError('NO_SOURCE', 200);
  if (!res.ok) throw new AppError('SOURCE_ERROR', 502);

  let json;
  try {
    json = await res.json();
  } catch {
    throw new AppError('SOURCE_ERROR', 502);
  }
  const hd = pick(json, p.pathHd);
  const sd = pick(json, p.pathSd);
  const result = {
    hd: isAllowedMediaUrl(hd) ? hd : null,
    sd: isAllowedMediaUrl(sd) ? sd : null,
  };
  if (!result.hd && !result.sd) throw new AppError('NO_SOURCE', 200);
  return result;
}

module.exports = { enabled, lookup, isAllowedMediaUrl };
