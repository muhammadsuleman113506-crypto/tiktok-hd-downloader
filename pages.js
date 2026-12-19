'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');

const VIEWS = path.join(__dirname, '..', '..', 'views');
const read = (f) => fs.readFileSync(path.join(VIEWS, f), 'utf8');

const layout = read('layout.html');
const bodies = {};

const PAGES = {
  '/': {
    file: 'home',
    title: 'TikTok HD Downloader – Download your own TikTok videos in HD',
    desc: 'Save TikTok videos you own or have permission to download. Free, private, English and Urdu, works on mobile and desktop.',
    scripts: ['downloader'],
  },
  '/how-to-use': {
    file: 'how-to-use',
    title: 'How to Use – TikTok HD Downloader',
    desc: 'Step-by-step guide to download your own TikTok videos in HD on Android, iPhone and desktop.',
    scripts: [],
  },
  '/about': {
    file: 'about',
    title: 'About Us – TikTok HD Downloader',
    desc: 'Why we built TikTok HD Downloader: a respectful, privacy-first tool for creators and for people with permission.',
    scripts: [],
  },
  '/contact': {
    file: 'contact',
    title: 'Contact Us – TikTok HD Downloader',
    desc: 'Questions, feedback or content removal requests? Send us a message.',
    scripts: ['contact'],
  },
  '/privacy': {
    file: 'privacy',
    title: 'Privacy Policy – TikTok HD Downloader',
    desc: 'What data TikTok HD Downloader processes, what it does not store, and the third parties involved.',
    scripts: [],
  },
  '/terms': {
    file: 'terms',
    title: 'Terms of Service – TikTok HD Downloader',
    desc: 'Rules for using TikTok HD Downloader, including the requirement to only download content you own or have permission for.',
    scripts: [],
  },
};

const NOT_FOUND = {
  file: '404',
  title: 'Page not found – TikTok HD Downloader',
  desc: 'This page does not exist.',
  scripts: [],
  noindex: true,
};

function bodyFor(file) {
  if (!bodies[file]) bodies[file] = read(`pages/${file}.html`);
  return bodies[file];
}

/** Public base URL: SITE_URL if set, otherwise derived (and validated) from the request. */
function baseUrl(req) {
  if (config.siteUrl) return config.siteUrl;
  const host = req.get('host') || '';
  if (/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return `${req.protocol}://${host}`;
  return `http://localhost:${config.port}`;
}

function contactBlock() {
  if (!config.contactEmail) return '';
  const e = config.contactEmail.replace(/[<>"'&]/g, '');
  return `<p class="mt"><span data-i18n="contact.email">Prefer email? Write to</span> <a href="mailto:${e}">${e}</a></p>`;
}

function render(req, route, status = 200) {
  const page = route === 404 ? NOT_FOUND : PAGES[route];
  const base = baseUrl(req);
  const canonicalPath = route === 404 ? '' : route === '/' ? '/' : route;
  const html = layout
    .replace('{{CONTENT}}', bodyFor(page.file))
    .replace(/\{\{A:(\S+?)\}\}/g, (_m, p) => (p === route ? 'aria-current="page"' : ''))
    .replace('{{SCRIPTS}}', page.scripts.map((s) => `<script src="/js/${s}.js" defer></script>`).join('\n  '))
    .replace('{{ROBOTS}}', page.noindex ? 'noindex, follow' : 'index, follow')
    .replace(/\{\{TITLE\}\}/g, page.title)
    .replace(/\{\{DESC\}\}/g, page.desc)
    .replace(/\{\{CANONICAL\}\}/g, base + canonicalPath)
    .replace(/\{\{CONTACT_BLOCK\}\}/g, contactBlock())
    .replace(/\{\{YEAR\}\}/g, String(new Date().getFullYear()))
    .replace(/\{\{SITE\}\}/g, base);
  return { html, status };
}

function sitemap(req) {
  const base = baseUrl(req);
  const urls = Object.keys(PAGES)
    .map((p) => `  <url><loc>${base}${p}</loc><changefreq>monthly</changefreq><priority>${p === '/' ? '1.0' : '0.6'}</priority></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

module.exports = { PAGES, render, sitemap, baseUrl };
