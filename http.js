'use strict';

class AppError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const USER_AGENT = 'TikTokHDDownloader/1.0 (lawful-use tool)';

/**
 * fetch() with a timeout. For streaming bodies the timer only covers the time
 * until the response headers arrive, so a large download is not cut off.
 */
function fetchT(url, init = {}, ms = 8000, streaming = false) {
  if (!streaming) {
    const t = AbortSignal.timeout(ms);
    const signal = init.signal ? AbortSignal.any([init.signal, t]) : t;
    return fetch(url, { ...init, signal });
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  const signal = init.signal ? AbortSignal.any([init.signal, ac.signal]) : ac.signal;
  return fetch(url, { ...init, signal }).finally(() => clearTimeout(timer));
}

module.exports = { AppError, USER_AGENT, fetchT };
