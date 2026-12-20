# TikTok HD Downloader

A bilingual (English / Urdu), mobile-first website for saving TikTok videos **you own or have permission to download**.
Node.js + Express backend, plain HTML/CSS/JavaScript front end, no database.

## What it does

| Feature | How it works |
|---|---|
| Link input, Paste button, Get video | Front end → `POST /api/resolve` |
| Video info (title, creator, ID) | TikTok's public **oEmbed** service (no login, no key) |
| Video preview player | TikTok's **official embedded player** (`tiktok.com/embed/v2/<id>`) |
| HD / Standard download | Only when a lawful **download source** is configured and returns a file. HD button appears only if the source returns an HD URL |
| Clear errors, loading animation | Every error code is translated into English and Urdu |
| Urdu / English, RTL layout | `public/js/i18n.js` (choice remembered in the browser) |
| Pages | Home, How to Use, About, Contact (working form), Privacy, Terms (+404) |
| SEO | Title, description, canonical, Open Graph, Twitter card, JSON-LD, `sitemap.xml`, `robots.txt` |

## Important: the download source (read this)

TikTok does not publish an endpoint that returns a video file for an arbitrary link. This project will not scrape TikTok, will not
bypass login, privacy or download restrictions, and will not remove watermarks or creator names. So:

* **Out of the box** you get the video info and the official player, and the page honestly says
  *"no lawful download source is connected"*. A download button is never shown unless a real file exists.
* To enable file downloads, connect **one source you are licensed or authorised to use** (a commercial API you have a contract with,
  or an API/partner arrangement authorised by TikTok) in `.env` (see below). Check that source's terms and TikTok's current developer
  terms yourself. The TikTok Display API, as far as we know, exposes metadata and an embed link, not a downloadable file, so check
  the current documentation before relying on it.
* For videos you posted yourself, TikTok's own **Save video** button (when you allow downloads) and **Settings → Account → Download your
  data** are the simplest official routes. The How to Use page tells visitors this.

Safety rules built into the code: visitors must confirm they have the right to download; only real `tiktok.com` links are accepted
(redirects are re-checked on every hop); download links are HMAC-signed and expire; the server only fetches `https` files from
allow-listed hosts, checks the content type and size, and streams the file. API keys and the real file URL never reach the browser.

## Project structure

```
tiktok-hd-downloader/
├─ package.json            dependencies and scripts
├─ .env.example            all settings (copy to .env)
├─ render.yaml             one-click blueprint for Render's free plan
├─ server/
│  ├─ index.js             Express app, security headers, pages, SEO files
│  ├─ config.js            reads .env
│  ├─ routes/api.js        /api/resolve, /api/download, /api/contact
│  └─ lib/
│     ├─ tiktok.js         URL validation, short-link resolving, oEmbed
│     ├─ provider.js       optional licensed download source adapter
│     ├─ token.js          signed, expiring download tokens
│     ├─ http.js           timeouts, error type
│     └─ pages.js          page templates, titles, canonical URLs, sitemap
├─ views/                  layout.html + pages/*.html (header, footer, SEO tags)
├─ public/
│  ├─ css/style.css        dark navy + purple theme, responsive, RTL
│  ├─ js/                  i18n.js, app.js, downloader.js, contact.js
│  └─ img/, favicon.ico, site.webmanifest   logo, favicon, Open Graph image, icons
└─ scripts/smoke-test.js   automated end-to-end test (uses local mock servers)
```

## Run it locally (Windows / macOS / Linux)

1. Install **Node.js 20 or newer** from nodejs.org.
2. In the project folder:
   ```bash
   npm install
   cp .env.example .env          # Windows: copy .env.example .env
   npm start
   ```
3. Open <http://localhost:3000>.

Run the tests any time with `npm test`.

## Run it on Android (Termux)

1. Install **Termux from F-Droid** (the Play Store version is outdated).
2. In Termux:
   ```bash
   pkg update && pkg upgrade
   pkg install nodejs git unzip
   termux-setup-storage            # allow access to your phone storage
   ```
3. Copy the project zip to your phone's Downloads folder, then:
   ```bash
   cd ~
   unzip ~/storage/downloads/tiktok-hd-downloader.zip
   cd tiktok-hd-downloader
   npm install
   cp .env.example .env
   npm start
   ```
4. Open Chrome on the same phone and go to `http://localhost:3000`.
5. To open it from another device on the same Wi-Fi, find the phone's IP address (`ifconfig` in Termux, look for `wlan0`), then browse to
   `http://PHONE-IP:3000`.
6. Stop the server with `Ctrl + C`. Android may pause Termux when it is in the background; use Termux's *Acquire wakelock* notification action to keep it running.

## Settings (.env)

| Variable | Purpose |
|---|---|
| `SITE_URL` | Your public address (no trailing slash); used for canonical, Open Graph and sitemap |
| `TOKEN_SECRET` | Long random secret that signs download links (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `TRUST_PROXY` | `1` on Render/Railway/Fly, `0` locally |
| `CONTACT_EMAIL` | Optional address shown on the Contact page |
| `CONTACT_WEBHOOK_URL` | Optional Discord/Slack-style webhook that receives contact messages |
| `PROVIDER_ENDPOINT` | URL of your licensed download source; `{url}` is replaced by the encoded TikTok link |
| `PROVIDER_METHOD`, `PROVIDER_BODY_FIELD` | `GET`, or `POST` with the link sent as JSON in this field |
| `PROVIDER_KEY`, `PROVIDER_KEY_HEADER`, `PROVIDER_KEY_PREFIX` | API key and how to send it (default header `Authorization: Bearer <key>`) |
| `PROVIDER_EXTRA_HEADERS` | Extra headers as JSON (for example `{"x-rapidapi-host":"..."}`) |
| `PROVIDER_PATH_HD`, `PROVIDER_PATH_SD` | Where the file URLs are in the provider's JSON, e.g. `data.hdplay` |
| `MEDIA_HOST_ALLOWLIST` | Host suffixes the server may download from (add your provider's file host) |
| `MAX_DOWNLOAD_MB` | Size limit per file (default 200) |

Example for a provider that answers `{"data":{"hdplay":"https://cdn.example.com/a.mp4","play":"https://cdn.example.com/b.mp4"}}`:

```
PROVIDER_ENDPOINT=https://api.example.com/video?url={url}
PROVIDER_KEY=your-key
PROVIDER_PATH_HD=data.hdplay
PROVIDER_PATH_SD=data.play
MEDIA_HOST_ALLOWLIST=cdn.example.com
```

## Deploy online for free (Render)

1. Create a free account at github.com and a **new private or public repository**; upload the project files (not `node_modules` or `.env`).
2. Create a free account at render.com → **New → Web Service** → connect your GitHub repo.
3. Settings: Runtime **Node**, Build command `npm install --omit=dev`, Start command `npm start`, Instance type **Free**.
   (Or choose **New → Blueprint** and Render reads `render.yaml`.)
4. Add environment variables: `NODE_ENV=production`, `TRUST_PROXY=1`, `TOKEN_SECRET=<random string>`, and any `PROVIDER_*` values.
5. Press **Create Web Service**. After the first deploy copy your address (for example `https://tiktok-hd-downloader.onrender.com`),
   set it as `SITE_URL`, and redeploy.
6. Open your address and test. Submit the sitemap (`/sitemap.xml`) in Google Search Console.

Good to know about free hosting:
* Free Render services **sleep after ~15 minutes without visitors**; the next visit takes up to a minute to wake it.
* The free disk is **wiped on restart**, so set `CONTACT_WEBHOOK_URL` to receive contact messages somewhere permanent.
* Bandwidth is limited. Because downloads stream through your server, heavy use may exceed free limits. Other free or trial options: Railway, Koyeb, Fly.io, Glitch-style hosts. Any host that runs Node 20+ works.
* A custom domain is optional; the free `*.onrender.com` address has HTTPS included.

## Before you go public

* Have a lawyer review the Privacy Policy and Terms for your country and for the provider you connect. They are sensible templates, not legal advice.
* Add your real contact email (`CONTACT_EMAIL`) and a content-removal process you will actually follow.
* Do not describe the site as affiliated with TikTok. The footer already says it is independent.
* Google Fonts are loaded from Google's servers; self-host the fonts if you want zero third-party requests.

## License

MIT. TikTok is a trademark of its owner; this project is independent.
