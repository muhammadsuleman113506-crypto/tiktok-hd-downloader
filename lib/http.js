
'use strict';

const USER_AGENT =
  'Mozilla/5.0 (compatible; TikTokDownloader/1.0)';

class AppError extends Error {
  constructor(code, status = 500, message = code) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
  }
}

async function fetchText(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {})
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new AppError(
        'UPSTREAM_ERROR',
        502,
        `Request failed: ${response.status}`
      );
    }

    return await response.text();
  } catch (error) {
    if (error instanceof AppError) throw error;

    throw new AppError(
      'FETCH_FAILED',
      502,
      error.message
    );
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  AppError,
  USER_AGENT,
  fetchText
};
