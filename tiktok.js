'use strict';

const config = require('../config');
const { AppError, USER_AGENT, fetchT } = require('./http');

// Only real TikTok web hosts are accepted. Nothing else is ever fetched.
const TIKTOK_HOST = /^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i;
const SHORT_HOST = /^(?:vm|vt)\.tiktok\.com$/i;

function parseInputUrl(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || s.length > 500) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (!TIKTOK_HOST.test(u.hostname)) return null;
  u.protocol = 'https:';
  u.port = '';
  u.hash = '';
  return u;
}

const VIDEO_PATH = /^\/@([A-Za-z0-9._-]{1,64})\/video\/(\d{6,25})\/?$/;

/** Follow TikTok short links (vm, vt and /t/ links) while checking every hop stays on tiktok.com. */
async function resolveShortLink(u) {
  let current = u;
  for (let i = 0; i < 4; i++) {
    const res = await fetchT(
      current.href,
      { redirect: 'manual', headers: { 'user-agent': USER_AGENT } },
      8000,
      true
    ).catch(() => {
      throw new AppError('UPSTREAM', 502);
    });
    try {
      res.body && (await res.body.cancel());
    } catch {
      /* ignore */
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      let next;
      try {
        next = new URL(loc, current);
      } catch {
        throw new AppError('BAD_URL', 400);
      }
      if (next.protocol !== 'https:' || !TIKTOK_HOST.test(next.hostname)) throw new AppError('BAD_URL', 400);
      current = next;
      if (VIDEO_PATH.test(current.pathname)) break;
      continue;
    }
    break;
  }
  return current;
}

/** Returns { canonical, videoId, username } or throws AppError. */
async function resolveCanonical(u) {
  let current = u;
  if (SHORT_HOST.test(current.hostname) || /^\/t\//.test(current.pathname)) {
    current = await resolveShortLink(current);
  }
  const m = VIDEO_PATH.exec(current.pathname);
  if (!m) throw new AppError('NOT_VIDEO', 400);
  return {
    canonical: `https://www.tiktok.com/@${m[1]}/video/${m[2]}`,
    username: m[1],
    videoId: m[2],
  };
}

function httpsOnly(v) {
  if (typeof v !== 'string') return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

/** Public TikTok oEmbed: title, creator and thumbnail of a public video. No login, no key. */
async function fetchOembed(canonical) {
  const endpoint = `${config.oembedEndpoint}?url=${encodeURIComponent(canonical)}`;
  let res;
  try {
    res = await fetchT(endpoint, { headers: { accept: 'application/json', 'user-agent': USER_AGENT } }, 8000);
  } catch {
    throw new AppError('UPSTREAM', 502);
  }
  if (res.status === 400 || res.status === 404) throw new AppError('NOT_FOUND', 404);
  if (!res.ok) throw new AppError('UPSTREAM', 502);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new AppError('UPSTREAM', 502);
  }
  if (!data || (!data.title && !data.author_name)) throw new AppError('NOT_FOUND', 404);
  return {
    title: String(data.title || '').slice(0, 300),
    authorName: String(data.author_name || '').slice(0, 100),
    authorUrl: httpsOnly(data.author_url),
    thumbnail: httpsOnly(data.thumbnail_url),
  };
}

module.exports = { parseInputUrl, resolveCanonical, fetchOembed };
