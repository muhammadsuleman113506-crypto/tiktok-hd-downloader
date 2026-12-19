'use strict';

const crypto = require('crypto');
const config = require('../config');

const b64 = (buf) => Buffer.from(buf).toString('base64url');

function mac(data) {
  return crypto.createHmac('sha256', config.tokenSecret).update(data).digest();
}

/** Signed, expiring token. The real media URL lives inside it and is never shown in the page. */
function sign(payload) {
  const body = b64(JSON.stringify({ ...payload, e: Math.floor(Date.now() / 1000) + config.tokenTtlSeconds }));
  return `${body}.${b64(mac(body))}`;
}

function verify(token) {
  if (typeof token !== 'string' || token.length > 4000) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = mac(body);
  let given;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!p || typeof p.e !== 'number' || p.e < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}

module.exports = { sign, verify };
