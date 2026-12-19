/* Shared UI: mobile menu and language button. */
(function () {
  'use strict';

  var menuBtn = document.getElementById('menu-btn');
  var nav = document.getElementById('nav');
  if (menuBtn && nav) {
    var setOpen = function (open) {
      nav.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    menuBtn.addEventListener('click', function () {
      setOpen(!nav.classList.contains('open'));
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });
  }

  var langBtn = document.getElementById('lang-toggle');
  if (langBtn && window.I18N) {
    langBtn.addEventListener('click', function () {
      window.I18N.toggle();
    });
  }
})();
