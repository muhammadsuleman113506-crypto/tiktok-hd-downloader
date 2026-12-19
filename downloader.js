/* Home page: resolve a link, show info + official preview, download through the server. */
(function () {
  'use strict';

  var t = function (k) { return window.I18N.t(k); };
  var form = document.getElementById('dl-form');
  var input = document.getElementById('url');
  var rights = document.getElementById('rights');
  var pasteBtn = document.getElementById('paste-btn');
  var submitBtn = document.getElementById('submit-btn');
  var statusEl = document.getElementById('status');
  var resultEl = document.getElementById('result');
  var dlBox = document.getElementById('dl-box');
  if (!form) return;

  var SVG_ICONS = {
    error: '<path d="M12 8v5m0 3h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.100 20.500h15.800a2 2 0 0 0 1.700-3L13.700 3.900a2 2 0 0 0-3.400 0z"/>',
    warn: '<path d="M12 9v4m0 3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"/>',
    ok: '<path d="M5 13l4 4L19 7"/>',
    info: '<path d="M12 11v5m0-8h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"/>'
  };
  var lastState = null; // remembered so messages can be re-translated on language change

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function alertBox(kind, text) {
    var box = el('div', 'alert ' + kind);
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = SVG_ICONS[kind] || SVG_ICONS.info; // static, trusted markup
    box.appendChild(svg);
    box.appendChild(el('div', '', text));
    return box;
  }

  function showStatus(kind, key) {
    statusEl.replaceChildren(alertBox(kind, t(key)));
    lastState = { kind: kind, key: key };
  }
  function clearStatus() {
    statusEl.replaceChildren();
    lastState = null;
  }
  function showLoading() {
    var wrap = el('div', 'card');
    var row = el('div', 'loading');
    row.appendChild(el('span', 'spinner'));
    row.appendChild(el('span', '', t('js.loading')));
    wrap.appendChild(row);
    var sk = el('div', 'skeleton');
    sk.appendChild(el('i'));
    sk.appendChild(el('i'));
    wrap.appendChild(sk);
    statusEl.replaceChildren(wrap);
    lastState = null;
  }

  function setBusy(busy) {
    submitBtn.disabled = busy;
    pasteBtn.disabled = busy;
    var label = submitBtn.querySelector('span');
    var icon = submitBtn.querySelector('svg');
    if (busy) {
      if (icon) icon.style.display = 'none';
      if (!submitBtn.querySelector('.spinner')) submitBtn.insertBefore(el('span', 'spinner'), label);
    } else {
      if (icon) icon.style.display = '';
      var sp = submitBtn.querySelector('.spinner');
      if (sp) sp.remove();
    }
  }

  /* ---------- paste ---------- */
  pasteBtn.addEventListener('click', function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      showStatus('info', 'js.pasteFail');
      input.focus();
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      text = (text || '').trim();
      if (!text) return showStatus('info', 'js.pasteEmpty');
      input.value = text;
      clearStatus();
      input.focus();
    }).catch(function () {
      showStatus('info', 'js.pasteFail');
      input.focus();
    });
  });

  /* ---------- resolve ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var url = input.value.trim();
    resultEl.hidden = true;
    if (!url) { showStatus('error', 'js.emptyUrl'); input.focus(); return; }
    if (!rights.checked) { showStatus('error', 'js.needRights'); rights.focus(); return; }

    showLoading();
    setBusy(true);
    fetch('/api/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url, rightsConfirmed: true })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, data: data };
      });
    }).then(function (r) {
      setBusy(false);
      if (!r.ok) {
        var key = 'msg.' + (r.data && r.data.error ? r.data.error : 'SERVER');
        showStatus('error', t(key) === key ? 'msg.SERVER' : key);
        return;
      }
      clearStatus();
      render(r.data);
    }).catch(function () {
      setBusy(false);
      showStatus('error', 'msg.NETWORK');
    });
  });

  /* ---------- render result ---------- */
  var current = null;

  function render(data) {
    current = data;
    var v = data.video;
    var d = data.download;

    document.getElementById('v-title').textContent = v.title || '—';
    var a = document.getElementById('v-author');
    a.textContent = '@' + (v.username || v.author);
    a.href = v.authorUrl;
    document.getElementById('v-id').textContent = v.id;
    document.getElementById('v-page').href = v.pageUrl;

    // Official TikTok embedded player (no file involved).
    var preview = document.getElementById('preview');
    preview.replaceChildren();
    if (/^https:\/\/www\.tiktok\.com\/embed\/v2\/\d+$/.test(v.embedUrl)) {
      var f = document.createElement('iframe');
      f.src = v.embedUrl;
      f.title = v.title || 'TikTok video';
      f.loading = 'lazy';
      f.allow = 'fullscreen';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-presentation');
      preview.appendChild(f);
    } else if (v.thumbnail) {
      var img = document.createElement('img');
      img.src = v.thumbnail;
      img.alt = v.title || '';
      img.referrerPolicy = 'no-referrer';
      preview.appendChild(img);
    }

    renderDownloads();
    resultEl.hidden = false;
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderDownloads() {
    if (!current) return;
    var d = current.download;
    var have = {};
    (d.qualities || []).forEach(function (q) { have[q.quality] = q.url; });

    var labels = [];
    if (have.hd) labels.push(t('js.qHD'));
    if (have.sd) labels.push(t('js.qSD'));
    document.getElementById('v-quality').textContent = labels.length ? labels.join(' · ') : t('js.qNone');

    dlBox.replaceChildren();
    if (d.status !== 'ready' || !labels.length) {
      dlBox.appendChild(alertBox(d.status === 'error' ? 'error' : 'warn', t('js.st.' + (d.status === 'ready' ? 'no_source' : d.status))));
      return;
    }
    var row = el('div', 'dl-row');
    row.appendChild(downloadButton('hd', have.hd));
    row.appendChild(downloadButton('sd', have.sd));
    dlBox.appendChild(row);
    if (!have.hd) dlBox.appendChild(el('p', 'small muted', t('js.hdMissing')));
  }

  function downloadButton(quality, href) {
    var isHd = quality === 'hd';
    var btn = el('button', 'btn ' + (isHd ? 'btn-hd' : 'btn-ghost'));
    btn.type = 'button';
    var tag = el('span', 'tag', isHd ? 'HD' : 'SD');
    var text = el('span', '', t(isHd ? 'js.dlHD' : 'js.dlSD'));
    btn.appendChild(tag);
    btn.appendChild(text);
    if (!href) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      return btn;
    }
    btn.addEventListener('click', function () { startDownload(btn, text, href, isHd); });
    return btn;
  }

  function startDownload(btn, text, href, isHd) {
    btn.disabled = true;
    text.textContent = t('js.preparing');
    // Ask the server first, so problems show a clear message instead of a broken download.
    fetch(href + '&check=1').then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error((data && data.error) || 'SERVER');
      });
    }).then(function () {
      var link = document.createElement('a');
      link.href = href;
      link.rel = 'noopener';
      link.download = '';
      document.body.appendChild(link);
      link.click();
      link.remove();
      statusEl.replaceChildren(alertBox('ok', t('js.started')));
      lastState = { kind: 'ok', key: 'js.started' };
    }).catch(function (err) {
      var key = 'msg.' + (err && err.message && /^[A-Z_]+$/.test(err.message) ? err.message : 'NETWORK');
      showStatus('error', t(key) === key ? 'msg.SERVER' : key);
    }).then(function () {
      btn.disabled = false;
      text.textContent = t(isHd ? 'js.dlHD' : 'js.dlSD');
    });
  }

  document.addEventListener('langchange', function () {
    if (lastState) showStatus(lastState.kind, lastState.key);
    if (current && !resultEl.hidden) renderDownloads();
  });
})();
