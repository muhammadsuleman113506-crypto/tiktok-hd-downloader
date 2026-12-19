/* Contact page form. */
(function () {
  'use strict';

  var form = document.getElementById('contact-form');
  if (!form) return;
  var t = function (k) { return window.I18N.t(k); };
  var statusEl = document.getElementById('c-status');
  var btn = document.getElementById('c-submit');
  var last = null;

  function show(kind, key) {
    last = { kind: kind, key: key };
    var box = document.createElement('div');
    box.className = 'alert ' + kind;
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    var msg = document.createElement('div');
    msg.textContent = t(key);
    box.appendChild(msg);
    statusEl.replaceChildren(box);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = {
      name: form.elements['name'].value.trim(),
      email: form.elements['email'].value.trim(),
      message: form.elements['message'].value.trim(),
      website: form.elements['website'].value
    };
    if (!data.name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email) || data.message.length < 10) {
      return show('error', 'js.invalidForm');
    }
    btn.disabled = true;
    show('info', 'js.sending');
    fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) throw new Error((body && body.error) || 'SERVER');
        form.reset();
        show('ok', 'js.sent');
      });
    }).catch(function (err) {
      var key = 'msg.' + (err && err.message && /^[A-Z_]+$/.test(err.message) ? err.message : 'NETWORK');
      show('error', t(key) === key ? 'msg.SERVER' : key);
    }).then(function () {
      btn.disabled = false;
    });
  });

  document.addEventListener('langchange', function () {
    if (last) show(last.kind, last.key);
  });
})();
